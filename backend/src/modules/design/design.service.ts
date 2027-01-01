import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  WEB_VERSION,
  buildDesignState,
  canRun,
  changeContent,
  dedupeLanguages,
  designChanges,
  migrateDesign,
  needsMigration,
} from '@qlarr/design-core';
import { EntityManager } from 'typeorm';
import { nowUtcString } from '../../common/datetime';
import { isUuid } from '../../common/validation';
import { EngineService } from '../../engine/engine.service';
import { ValidationJsonOutput } from '../../engine/engine.types';
import { FILE_HELPER, FileHelper } from '../../integrations/filesystem/file-helper';
import { SurveyFolder } from '../../integrations/filesystem/survey-folder';
import { DbContext } from '../../database/db-context';
import { JobsService } from '../../jobs/jobs.service';
import { renameCodeInCalculations } from '../calculations/calculations.repository';
import { statusFromDb } from '../surveys/survey.enums';
import { SurveyEntity } from '../surveys/survey.entity';
import {
  SurveyIsClosedException,
  SurveyNotFoundException,
  SurveyNotPublishedException,
} from '../surveys/survey.exceptions';
import { VersionEntity } from '../surveys/version.entity';
import { VersionRepository } from './version.repository';
import {
  DesignSnapshotService,
  SnapshotInput,
} from './design-snapshot.service';
import {
  DesignDiffDto,
  DesignDto,
  OfflineDesignRequest,
  PublishInfo,
  SnapshotListDto,
  VersionDto,
} from './design.dto';
import { QuotaService, QuotaStatusDto } from './quota.service';
import {
  DesignException,
  DesignOutOfSyncException,
  InvalidDesignException,
  InvalidTranslationsCsvException,
  NoPublishedVersionException,
  NothingToRevertException,
  SnapshotNotFoundException,
  TranslationsCsvNotUtf8Exception,
} from './design.exceptions';
import {
  csvChanges,
  decodeCsv,
  DesignState,
  parseCsv,
  toCsv,
  toCsvRows,
} from './translations-csv';

export interface SaveOptions {
  sampleSurvey?: boolean;
  userId?: string | null;
}

export interface ProcessedSurvey {
  survey: SurveyEntity;
  version: VersionEntity;
  output: ValidationJsonOutput;
}

/**
 * Survey design load + edit (the edit loop). A design
 * is the engine's `ValidationJsonOutput`, stored per-version as an S3 file under
 * `design/<version>`; the `versions` row tracks version/sub-version/valid/
 * published. Each edit re-validates through the engine and writes a new version
 * (or bumps the sub-version of an unpublished one).
 *
 * `changeCode`, `publish` and `offlineDesignDiff` land in the next slice.
 */
@Injectable()
export class DesignService {
  private readonly logger = new Logger(DesignService.name);

  constructor(
    private readonly db: DbContext,
    private readonly versions: VersionRepository,
    @Inject(FILE_HELPER) private readonly files: FileHelper,
    private readonly engine: EngineService,
    private readonly snapshots: DesignSnapshotService,
    private readonly quotas: QuotaService,
    private readonly jobs: JobsService,
  ) {}

  private surveys() {
    return this.db.manager.getRepository(SurveyEntity);
  }

  async getDesign(surveyId: string): Promise<DesignDto> {
    const processed = await this.getProcessedSurvey(surveyId, false);
    return {
      designerInput: this.engine.toDesignerInput(processed.output),
      versionDto: this.toVersionDto(processed.version, processed.survey.status),
    };
  }

  async setDesign(
    surveyId: string,
    design: Record<string, unknown>,
    version: number,
    opts: SaveOptions = {},
  ): Promise<DesignDto> {
    const { survey, latest } = await this.editableDraft(surveyId, version);
    const toSave = withCleanLanguages(design);
    if (opts.sampleSurvey) {
      const output = await this.engine.validate(JSON.stringify(toSave));
      return this.saveDraft(survey, latest, output, null, opts.userId);
    }
    const { version: current, output: before } = await this.loadVersion(surveyId, latest);
    const output = await this.engine.process(toSave, before.survey);
    const snapshot = await this.snapshotBefore(survey, current, before);
    return this.saveDraft(survey, current, output, snapshot, opts.userId);
  }

  async restoreSnapshot(
    surveyId: string,
    snapshotId: string,
    version: number,
    subVersion: number,
    userId: string | null = null,
  ): Promise<DesignDto> {
    const { survey, latest } = await this.editableDraft(surveyId, version, subVersion);
    const output = await this.loadSnapshot(surveyId, snapshotId);
    return this.saveDraft(survey, latest, output, null, userId, (tx) =>
      this.snapshots.deleteFrom(surveyId, snapshotId, tx),
    );
  }

  /** A snapshot as the designer loads it, for a read-only preview. Writes nothing. */
  async previewSnapshot(
    surveyId: string,
    snapshotId: string,
  ): Promise<{ designerInput: DesignDto['designerInput'] }> {
    const output = await this.loadSnapshot(surveyId, snapshotId);
    return { designerInput: this.engine.toDesignerInput(output) };
  }

  async restorePublished(
    surveyId: string,
    version: number,
    subVersion: number,
  ): Promise<DesignDto> {
    const { survey, latest } = await this.editableDraft(surveyId, version, subVersion);
    const publishedRow = await this.versions.findLatestPublished(surveyId);
    if (!publishedRow || latest.published) throw new NothingToRevertException();
    const { version: published, output } = await this.loadVersion(surveyId, publishedRow);

    // No undo: every restore point is newer than the published version (publish
    // clears the history), so they all go with the draft.
    survey.lastModified = nowUtcString();
    await this.db.manager.transaction(async (tx) => {
      // First: it locks the calculations row before the responses, the order
      // a Compute's results write takes them in, so the two can't deadlock.
      await this.jobs.onDesignChange(tx, surveyId);
      await this.snapshots.deleteAll(surveyId, tx);
      await this.versions.repointResponses(surveyId, latest.version, published.version, tx);
      await this.versions.deleteVersion(surveyId, latest.version, tx);
      await tx.getRepository(SurveyEntity).save(survey);
    });
    try {
      await this.files.delete(surveyId, SurveyFolder.Design, String(latest.version));
    } catch {
      // best-effort cleanup: the next draft reuses this version and overwrites the file
    }

    return {
      designerInput: this.engine.toDesignerInput(output),
      versionDto: this.toVersionDto(published, survey.status),
    };
  }

  async listSnapshots(surveyId: string): Promise<SnapshotListDto> {
    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    return { snapshots: await this.snapshots.list(surveyId) };
  }

  /**
   * The draft to write to. Restores also pass `subVersion`: they replace the
   * whole design, so any save since the client's last read is a conflict.
   * Autosave sends a diff, which merges, so it only checks `version`.
   */
  private async editableDraft(
    surveyId: string,
    version: number,
    subVersion?: number,
  ): Promise<{ survey: SurveyEntity; latest: VersionEntity }> {
    const draft = await this.loadDraft(surveyId);
    if (
      version !== draft.latest.version ||
      (subVersion !== undefined && subVersion !== draft.latest.subVersion)
    ) {
      throw new DesignOutOfSyncException(draft.latest.subVersion);
    }
    return draft;
  }

  private async loadDraft(
    surveyId: string,
  ): Promise<{ survey: SurveyEntity; latest: VersionEntity }> {
    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    if (survey.status === 'CLOSED') throw new SurveyIsClosedException();

    const latest = await this.versions.findLatest(surveyId);
    if (!latest) throw new DesignException();
    return { survey, latest };
  }

  /** The design as it was before this save, if a snapshot is due. */
  private async snapshotBefore(
    survey: SurveyEntity,
    latest: VersionEntity,
    before: ValidationJsonOutput,
  ): Promise<SnapshotInput | null> {
    if (!(await this.snapshots.isDue(survey.id))) return null;
    return {
      surveyId: survey.id,
      survey: before.survey,
      webVersion: latest.webVersion,
      savedAt: latest.lastModified,
      userId: latest.lastModifiedBy,
    };
  }

  private async saveDraft(
    survey: SurveyEntity,
    latest: VersionEntity,
    output: ValidationJsonOutput,
    snapshot: SnapshotInput | null,
    userId: string | null | undefined,
    alsoInTx?: (tx: EntityManager) => Promise<void>,
  ): Promise<DesignDto> {
    const versionToSave = latest.published ? latest.version + 1 : latest.version;
    const subVersionToSave = latest.published ? 1 : latest.subVersion + 1;

    // File first: storage calls stay out of the transaction so a slow write
    // can't hold its row locks. If the DB write then fails, the draft file is
    // one sub-version ahead of its row; the next save overwrites it.
    await this.files.uploadText(
      survey.id,
      SurveyFolder.Design,
      JSON.stringify(output),
      String(versionToSave),
    );

    // Version row + survey stamp + calculations reset as one transaction.
    survey.lastModified = nowUtcString();
    const entity = await this.db.manager.transaction(async (tx) => {
      if (snapshot) await this.snapshots.create(snapshot, tx);
      if (alsoInTx) await alsoInTx(tx);
      const e = await this.versions.save(
        {
          version: versionToSave,
          surveyId: survey.id,
          subVersion: subVersionToSave,
          valid: isValid(output),
          published: false,
          schema: output.schema,
          webVersion: WEB_VERSION,
          lastModified: nowUtcString(),
          lastModifiedBy: userId ?? null,
        },
        tx,
      );
      await tx.getRepository(SurveyEntity).save(survey);
      await this.jobs.onDesignChange(tx, survey.id);
      return e;
    });

    return {
      designerInput: this.engine.toDesignerInput(output),
      versionDto: this.toVersionDto(entity, survey.status),
    };
  }

  /**
   * A version's design, migrated first if it was saved with an older web
   * version. A migrated design is re-processed and saved back under a new
   * sub-version, so offline clients pick it up; the returned row is current.
   * A migration that changes the response schema is refused and the design
   * served as saved, since stored responses depend on it.
   */
  private async loadVersion(
    surveyId: string,
    row: VersionEntity,
  ): Promise<{ version: VersionEntity; output: ValidationJsonOutput }> {
    const json = await this.files.getText(surveyId, SurveyFolder.Design, String(row.version));
    const output = JSON.parse(json) as ValidationJsonOutput;
    if (!needsMigration(row.webVersion)) return { version: row, output };

    const migrated = await this.migrate(output, row.webVersion);
    if (!sameJson(output.schema, migrated.schema)) {
      this.logger.error(
        `Migrating survey ${surveyId} v${row.version} from web version ${row.webVersion} changed its response schema; serving it unmigrated`,
      );
      return { version: row, output };
    }
    await this.files.uploadText(
      surveyId,
      SurveyFolder.Design,
      JSON.stringify(migrated),
      String(row.version),
    );
    const version = await this.versions.save({
      ...row,
      subVersion: row.subVersion + 1,
      valid: isValid(migrated),
      schema: migrated.schema,
      webVersion: WEB_VERSION,
      lastModified: nowUtcString(),
    });
    return { version, output: migrated };
  }

  /**
   * A validated design saved with web version `from`, migrated like an editor
   * save: the flat survey json, changed in place, and its changes applied onto it.
   */
  private async migrate(
    output: ValidationJsonOutput,
    from: number,
  ): Promise<ValidationJsonOutput> {
    const state = buildDesignState({}, { designerInput: this.engine.toDesignerInput(output) });
    migrateDesign(state, from);
    return this.engine.process(designChanges(state, state.latest), output.survey);
  }

  /** A snapshot's design, validated and migrated if it was saved with an older web version. */
  private async loadSnapshot(surveyId: string, snapshotId: string): Promise<ValidationJsonOutput> {
    const target = await this.snapshots.load(surveyId, snapshotId);
    if (!target) throw new SnapshotNotFoundException();
    const output = await this.engine.validate(JSON.stringify(target.survey));
    return needsMigration(target.webVersion) ? this.migrate(output, target.webVersion) : output;
  }

  /** The survey's texts as CSV, one column per survey language. */
  async exportTranslations(surveyId: string): Promise<string> {
    const { designerInput } = await this.getDesign(surveyId);
    return toCsv(toCsvRows(designerInput.state as DesignState));
  }

  /** Applies a translations CSV with the designer's own `changeContent`, as one design save. */
  async importTranslations(
    surveyId: string,
    file: Uint8Array,
    overrideMainLang: boolean,
    userId: string | null = null,
  ): Promise<{ updated: number; design: DesignDto }> {
    const csv = decodeCsv(file);
    if (csv === null) throw new TranslationsCsvNotUtf8Exception();
    const design = await this.getDesign(surveyId);
    const saved = design.designerInput.state as DesignState;
    const changes = csvChanges(parseCsv(csv), saved, overrideMainLang);
    if (!changes) throw new InvalidTranslationsCsvException();
    if (!changes.length) return { updated: 0, design };

    // The functions the designer's reducers call, so each text also gets its
    // `{{…}}` format instructions and embedded resources.
    const state = buildDesignState({}, design);
    changes.forEach((change) => changeContent(state, change));

    // changeContent only touches state[code], so the diff is those components.
    const codes = [...new Set(changes.map((change) => change.code))];
    const diff = Object.fromEntries(codes.map((code) => [code, state[code]]));
    return {
      updated: changes.length,
      design: await this.setDesign(surveyId, diff, design.versionDto.version, { userId }),
    };
  }

  /** Rename a component code, re-validate, and store as a new version. */
  async changeCode(
    surveyId: string,
    from: string,
    to: string,
    userId: string | null = null,
  ): Promise<DesignDto> {
    const draft = await this.loadDraft(surveyId);
    const { survey } = draft;
    const { version: latest, output: before } = await this.loadVersion(surveyId, draft.latest);
    const output = await this.engine.changeCode(JSON.stringify(before), from, to);
    const snapshot = await this.snapshotBefore(survey, latest, before);
    return this.saveDraft(survey, latest, output, snapshot, userId, (tx) =>
      renameCodeInCalculations(tx, surveyId, from, to),
    );
  }

  /**
   * Publish the working version. Enforces version/valid/
   * continuity checks, activates the survey, and — for a re-publish with no
   * material change (identical component index) — collapses the working version
   * back into the published one (migrating responses + bumping its sub-version)
   * rather than creating a new published version. Finally prunes unused resources.
   */
  async publish(
    surveyId: string,
    version: number,
    subVersion: number,
  ): Promise<VersionDto> {
    const latestRow = await this.versions.findLatest(surveyId);
    if (!latestRow) throw new DesignException();
    const latestPublishedRow = await this.versions.findLatestPublished(surveyId);
    if (version !== latestRow.version || subVersion !== latestRow.subVersion) {
      throw new DesignOutOfSyncException(latestRow.subVersion);
    }
    if (
      (!latestPublishedRow && latestRow.version !== 1) ||
      (latestPublishedRow && latestRow.version - latestPublishedRow.version > 1)
    ) {
      throw new DesignOutOfSyncException(latestRow.subVersion);
    }
    const { version: latest, output: newOutput } = await this.loadVersion(surveyId, latestRow);
    if (!latest.valid) throw new InvalidDesignException();

    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    if (survey.status !== 'ACTIVE') {
      survey.status = 'ACTIVE';
      survey.lastModified = nowUtcString();
      await this.surveys().save(survey);
    }

    let saved: VersionEntity;
    if (!latestPublishedRow) {
      // First publish ever — the row write and clearing the history, together.
      saved = await this.db.manager.transaction(async (tx) => {
        await this.snapshots.deleteAll(surveyId, tx);
        return this.versions.save(
          {
            ...latest,
            published: true,
            version: 1,
            subVersion: 1,
            lastModified: nowUtcString(),
          },
          tx,
        );
      });
    } else {
      const { version: latestPublished, output: oldOutput } = await this.loadVersion(
        surveyId,
        latestPublishedRow,
      );
      const oldIndex = oldOutput.componentIndexList;
      survey.lastModified = nowUtcString();

      if (sameComponentIndex(oldIndex, newOutput.componentIndexList)) {
        // No material change → fold the working version into the published one.
        // Upload the folded design to the published slot FIRST: S3 can't join
        // the DB transaction, so ordering it before the row delete leaves both
        // design files on a mid-failure (recoverable) rather than neither.
        await this.files.uploadText(
          surveyId,
          SurveyFolder.Design,
          JSON.stringify(newOutput),
          String(latestPublished.version),
        );
        // Re-point responses, drop the working version row, bump the published
        // row, and stamp the survey as ONE transaction — a failure here rolls
        // back all of it, so responses never end up pointing at a deleted
        // version.
        saved = await this.db.manager.transaction(async (tx) => {
          await this.snapshots.deleteAll(surveyId, tx);
          await this.versions.repointResponses(
            surveyId,
            latest.version,
            latestPublished.version,
            tx,
          );
          await this.versions.deleteVersion(surveyId, latest.version, tx);
          await tx.getRepository(SurveyEntity).save(survey);
          return this.versions.save(
            {
              ...latestPublished,
              published: true,
              subVersion: latestPublished.subVersion + 1,
              lastModified: nowUtcString(),
            },
            tx,
          );
        });
        // Post-commit cleanup: the working version row is gone, so its design
        // file is now unreferenced; an orphan here is harmless and re-pruned.
        await this.files.delete(surveyId, SurveyFolder.Design, String(latest.version));
      } else {
        // Material change → a new published version + survey stamp, together.
        saved = await this.db.manager.transaction(async (tx) => {
          await this.snapshots.deleteAll(surveyId, tx);
          await tx.getRepository(SurveyEntity).save(survey);
          return this.versions.save(
            {
              ...latest,
              published: true,
              subVersion: 1,
              lastModified: nowUtcString(),
            },
            tx,
          );
        });
      }
    }

    const resources = this.engine.resources(newOutput);
    if (survey.image) resources.push(survey.image);
    await this.cleanUnusedResources(surveyId, new Set(resources));

    return this.toVersionDto(saved, survey.status);
  }

  /**
   * Offline sync diff. If the client already has
   * the latest published version, echo its publish marker; otherwise return the
   * published design plus the resource files that changed since the client's
   * last sync.
   */
  async offlineDesignDiff(
    surveyId: string,
    request: OfflineDesignRequest,
  ): Promise<DesignDiffDto> {
    const { clientWebVersion = 1, ...publishInfo } = request;
    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    if (survey.status === 'CLOSED') throw new SurveyIsClosedException();

    const publishedRow = await this.versions.findLatestPublished(surveyId);
    if (!publishedRow) throw new NoPublishedVersionException();
    // Only a design that needs migrating is loaded up front (it gets a new
    // sub-version); an up-to-date client is answered from the row alone.
    let published = publishedRow;
    let output: ValidationJsonOutput | undefined;
    if (needsMigration(publishedRow.webVersion)) {
      ({ version: published, output } = await this.loadVersion(surveyId, publishedRow));
    }
    const latestInfo: PublishInfo = {
      version: published.version,
      subVersion: published.subVersion,
      lastModified: published.lastModified ?? '',
    };

    if (!canRun(published.webVersion, clientWebVersion)) {
      return { files: [], publishInfo, canRun: false };
    }
    if (
      published.version === publishInfo.version &&
      published.subVersion === publishInfo.subVersion
    ) {
      return { files: [], publishInfo, canRun: true };
    }

    output ??= (await this.loadVersion(surveyId, published)).output;
    const files = await this.files.surveyResourcesFiles(
      surveyId,
      this.engine.resources(output),
      publishInfo.lastModified,
    );
    return { files, publishInfo: latestInfo, canRun: true, validationJsonOutput: output };
  }

  /** Delete resource files no longer referenced by the (published) design. */
  private async cleanUnusedResources(
    surveyId: string,
    keep: Set<string>,
  ): Promise<void> {
    const files = await this.files.listSurveyResources(surveyId);
    for (const file of files) {
      if (!file.name.endsWith('metadata') && !keep.has(file.name)) {
        try {
          await this.files.delete(surveyId, SurveyFolder.Resources, file.name);
        } catch {
          // best-effort cleanup
        }
      }
    }
  }

  async quotaStatus(surveyId: string): Promise<QuotaStatusDto> {
    const draft = await this.getProcessedSurvey(surveyId, false);
    const published = (await this.versions.findLatestPublished(surveyId))
      ? await this.getProcessedSurvey(surveyId, true)
      : null;
    return this.quotas.status(draft.survey, draft.output, published?.output ?? null);
  }

  /** Load a survey's processed design (from S3) for the latest or published version. */
  async getProcessedSurvey(
    surveyId: string,
    published: boolean,
  ): Promise<ProcessedSurvey> {
    // A malformed id (e.g. a mistyped run link) would fail the uuid cast with a 500.
    if (!isUuid(surveyId)) throw new SurveyNotFoundException();
    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    const version = published
      ? await this.versions.findLatestPublished(surveyId)
      : await this.versions.findLatest(surveyId);
    if (!version) {
      // No published version is a normal state (a run link opened before the
      // first publish); no version at all means broken data.
      throw published ? new SurveyNotPublishedException() : new DesignException();
    }
    return { survey, ...(await this.loadVersion(surveyId, version)) };
  }

  /** Load a survey's processed design (from S3) for a specific version. */
  async getProcessedSurveyByVersion(
    surveyId: string,
    version: number,
  ): Promise<ProcessedSurvey> {
    const survey = await this.surveys().findOne({ where: { id: surveyId } });
    if (!survey) throw new SurveyNotFoundException();
    const versionRow = await this.versions.findByVersion(surveyId, version);
    if (!versionRow) throw new DesignException();
    return { survey, ...(await this.loadVersion(surveyId, versionRow)) };
  }

  private toVersionDto(v: VersionEntity, statusDb: string | null): VersionDto {
    return {
      surveyId: v.surveyId,
      version: v.version,
      subVersion: v.subVersion,
      valid: v.valid,
      published: v.published,
      lastModified: v.lastModified,
      webVersion: v.webVersion,
      status: statusFromDb(statusDb),
    };
  }
}

interface SurveyLanguages {
  defaultLang?: { code: string };
  additionalLang?: { code: string }[];
}

/**
 * A save can arrive listing a language twice, or listing the survey's primary
 * language among its translations — an older client, a replayed edit, a
 * hand-built payload. Stored that way, every client afterwards draws two chips
 * for one set of text, so the save is cleaned rather than rejected: the
 * duplicate is never something the user asked for or could correct.
 */
function withCleanLanguages(design: Record<string, unknown>): Record<string, unknown> {
  const survey = design.Survey as SurveyLanguages | undefined;
  if (!survey?.additionalLang?.length) return design;

  const additionalLang = dedupeLanguages(survey.additionalLang, survey.defaultLang?.code);
  if (additionalLang.length === survey.additionalLang.length) return design;

  return { ...design, Survey: { ...survey, additionalLang } };
}

/** A design is valid when its survey has no `errors`. */
function isValid(output: ValidationJsonOutput): boolean {
  const errors = output.survey?.errors;
  return Array.isArray(errors) ? errors.length === 0 : true;
}

/** Structural equality of two component-index lists. */
function sameComponentIndex(a: unknown[], b: unknown[]): boolean {
  return sameJson(a, b);
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
