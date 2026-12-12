import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomUUID } from 'crypto';
import { stripTags } from '../../common/strip-tags';
import { DbContext } from '../../database/db-context';
import { EngineService } from '../../engine/engine.service';
import { ResponseField } from '../../engine/engine.types';
import { DesignService } from '../design/design.service';
import {
  dataTypeName,
  resolveListAndEnumValues,
  valueDataTypes,
} from '../responses/value-labels';

export type LiveEvent = 'response.submitted' | 'response.deleted';

/** One `.value` field of a survey, with what's needed to label it. */
interface LabeledField {
  key: string;
  questionCode: string;
  componentCodes: string[];
  dataType: unknown;
}

/** A survey's labels and `.value` fields, in design order. */
interface LabelContext {
  labels: Record<string, string>;
  fields: LabeledField[];
}

/** An authenticated API key; `surveyIds` null means every survey. */
export interface ApiKey {
  id: string;
  surveyIds: string[] | null;
}

const KEY_PREFIX = 'qlarr_';
const RETRY_DELAYS_MS = [1_000, 5_000, 25_000];
const MAX_PAGE = 500;
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/**
 * Live tables (throwaway prototype): API keys, the read side of the public
 * API, and webhook delivery. Webhooks are sent in-process with a few retries;
 * a real version would deliver them through the jobs queue.
 */
@Injectable()
export class LiveTablesService {
  private readonly logger = new Logger(LiveTablesService.name);

  constructor(
    private readonly db: DbContext,
    private readonly design: DesignService,
    private readonly engine: EngineService,
  ) {}

  private query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.manager.query(sql, params);
  }

  // ---- API keys ----

  /** `surveyIds` null: the key can access every survey. */
  async createKey(name: string, surveyIds: string[] | null, userId: string) {
    const key = KEY_PREFIX + randomBytes(32).toString('base64url');
    const id = randomUUID();
    await this.query(
      `INSERT INTO api_keys (id, name, prefix, key_hash, survey_ids, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())`,
      [id, name, key.slice(0, 12), hashKey(key), surveyIds?.length ? surveyIds : null, userId],
    );
    return { id, name, key };
  }

  listKeys() {
    return this.query(
      `SELECT k.id, k.name, k.prefix, k.created_at AS "createdAt",
              k.last_used_at AS "lastUsedAt",
              CASE WHEN k.survey_ids IS NULL THEN NULL ELSE
                COALESCE((SELECT json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
                            FROM surveys s WHERE s.id = ANY(k.survey_ids)), '[]'::json)
              END AS surveys
         FROM api_keys k ORDER BY k.created_at DESC`,
    );
  }

  async revokeKey(id: string): Promise<void> {
    await this.query(`DELETE FROM api_keys WHERE id = $1`, [id]);
  }

  /** The key, or null when unknown/revoked. */
  async authenticate(key: string): Promise<ApiKey | null> {
    if (!key.startsWith(KEY_PREFIX)) return null;
    const [row] = await this.query<ApiKey>(
      `SELECT id, survey_ids AS "surveyIds" FROM api_keys WHERE key_hash = $1`,
      [hashKey(key)],
    );
    if (!row) return null;
    await this.query(`UPDATE api_keys SET last_used_at = now() WHERE id = $1`, [row.id]);
    return row;
  }

  /** A survey outside the key's scope looks the same as a missing one. */
  assertAllowed(key: ApiKey, surveyId: string): void {
    if (key.surveyIds && !key.surveyIds.includes(surveyId)) {
      throw new NotFoundException('Survey not found');
    }
  }

  /** Every survey, for picking a key's scope. */
  allSurveys() {
    return this.query(`SELECT id, name FROM surveys ORDER BY name`);
  }

  // ---- Read API ----

  listSurveys(key: ApiKey) {
    return this.query(
      `SELECT id, name, status FROM surveys
        WHERE $1::uuid[] IS NULL OR id = ANY($1::uuid[])
        ORDER BY creation_date DESC`,
      [key.surveyIds],
    );
  }

  /** The column labels: each `.value` field's code, question text and type. */
  async fields(surveyId: string) {
    const ctx = await this.labelContext(surveyId);
    return ctx.fields.map((f) => ({
      code: f.key,
      label: f.componentCodes
        .map((c) => ctx.labels[c])
        .filter((l) => l)
        .join(' - '),
      type: dataTypeName(f.dataType) ?? null,
    }));
  }

  /**
   * The published design's labels (default language, as the export resolves
   * them) and its `.value` fields in design order.
   */
  private async labelContext(surveyId: string): Promise<LabelContext> {
    const processed = await this.design.getProcessedSurvey(surveyId, true);
    const survey = processed.output.survey;
    const lang = (survey.defaultLang as { code?: string } | undefined)?.code ?? 'en';
    const labels: Record<string, string> = {};
    for (const [code, value] of Object.entries(this.engine.labels(survey, lang))) {
      if (value !== '') labels[code] = stripTags(value).replace(/\{\{.*?\}\}/g, '{{...}}');
    }
    const order = processed.output.componentIndexList.map((c) => c.code);
    const dataTypes = valueDataTypes(processed.output.schema);
    const fields = processed.output.schema
      .filter((f: ResponseField) => String(f.columnName) === 'VALUE')
      .sort((a, b) => order.indexOf(a.componentCode) - order.indexOf(b.componentCode))
      .map((f) => {
        const parts = this.engine.splitToComponentCodes(f.componentCode);
        return {
          key: `${f.componentCode}.value`,
          questionCode: parts[0],
          componentCodes: parts.map((_, i) => parts.slice(0, i + 1).join('')),
          dataType: dataTypes[f.componentCode],
        };
      });
    return { labels, fields };
  }

  /** `values` as readable strings, keyed by the same codes. */
  private textFor(values: Record<string, unknown>, ctx: LabelContext) {
    const text: Record<string, string> = {};
    for (const f of ctx.fields) {
      const v = resolveListAndEnumValues(values[f.key], f.questionCode, f.dataType, ctx.labels);
      text[f.key] = toText(v);
    }
    return text;
  }

  private withText<T extends { values: Record<string, unknown> }>(rows: T[], ctx: LabelContext) {
    return rows.map((r) => ({ ...r, text: this.textFor(r.values, ctx) }));
  }

  /**
   * Submitted responses in the order the server received them, from `since`
   * (a `receivedAt`, inclusive, so a client resuming from its last seen one may
   * get that response again). With `latest`, the newest `limit` instead
   * (Zapier's sample data).
   */
  async submittedResponses(
    surveyId: string,
    since: string | undefined,
    limit: number,
    latest: boolean,
  ) {
    await this.assertSurvey(surveyId);
    const rows = await this.query<{ values: Record<string, unknown> }>(
      `SELECT ${this.responseColumns('r')}
         FROM responses r
        WHERE r.survey_id = $1 AND r.preview = false AND r.received_at IS NOT NULL
          AND ($2::timestamp IS NULL OR r.received_at >= $2::timestamp)
        ORDER BY r.received_at ${latest ? 'DESC' : 'ASC'}, r.id
        LIMIT $3`,
      [surveyId, since ?? null, Math.min(Math.max(limit, 1), MAX_PAGE)],
    );
    if (!rows.length) return rows;
    return this.withText(rows, await this.labelContext(surveyId));
  }

  async deletedResponses(surveyId: string, since: string | undefined) {
    await this.assertSurvey(surveyId);
    return this.query(
      `SELECT response_id AS id, to_char(deleted_at, ${ISO}) AS "deletedAt"
         FROM deleted_responses
        WHERE survey_id = $1 AND ($2::timestamp IS NULL OR deleted_at >= $2::timestamp)
        ORDER BY deleted_at`,
      [surveyId, since ?? null],
    );
  }

  private responseColumns(t: string): string {
    return `${t}.id, ${t}.survey_response_index AS index,
            to_char(${t}.start_date, ${ISO}) AS "startDate",
            to_char(${t}.submit_date, ${ISO}) AS "submitDate",
            to_char(${t}.received_at, ${ISO}) AS "receivedAt",
            ${t}.lang, COALESCE(${t}."values", '{}'::jsonb) AS "values"`;
  }

  private async assertSurvey(surveyId: string): Promise<void> {
    const rows = await this.query(`SELECT 1 FROM surveys WHERE id = $1`, [surveyId]);
    if (!rows.length) throw new NotFoundException('Survey not found');
  }

  // ---- Webhooks ----

  /** `apiKeyId` is null for a webhook an admin added in the survey settings. */
  async subscribe(
    apiKeyId: string | null,
    surveyId: string,
    targetUrl: string,
    events: LiveEvent[],
  ) {
    await this.assertSurvey(surveyId);
    const id = randomUUID();
    const secret = randomBytes(24).toString('base64url');
    await this.query(
      `INSERT INTO webhook_subscriptions (id, api_key_id, survey_id, target_url, secret, events, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())`,
      [id, apiKeyId, surveyId, targetUrl, secret, events],
    );
    return { id, secret };
  }

  /** A survey's webhooks, with the API key that added each (none: an admin). */
  listWebhooks(surveyId: string) {
    return this.query(
      `SELECT w.id, w.target_url AS url, w.events, w.created_at AS "createdAt",
              k.name AS "apiKeyName"
         FROM webhook_subscriptions w
         LEFT JOIN api_keys k ON k.id = w.api_key_id
        WHERE w.survey_id = $1
        ORDER BY w.created_at`,
      [surveyId],
    );
  }

  async deleteWebhook(surveyId: string, id: string): Promise<void> {
    await this.query(
      `DELETE FROM webhook_subscriptions WHERE id = $1 AND survey_id = $2`,
      [id, surveyId],
    );
  }

  async unsubscribe(apiKeyId: string, id: string): Promise<void> {
    await this.query(
      `DELETE FROM webhook_subscriptions WHERE id = $1 AND api_key_id = $2`,
      [id, apiKeyId],
    );
  }

  /** A response was submitted (live run or offline upload). Never throws. */
  async onSubmitted(surveyId: string, responseId: string): Promise<void> {
    try {
      const [response] = await this.query<{ values: Record<string, unknown> }>(
        `SELECT ${this.responseColumns('r')} FROM responses r WHERE r.id = $1`,
        [responseId],
      );
      if (response) {
        const [withText] = this.withText([response], await this.labelContext(surveyId));
        this.emit(surveyId, 'response.submitted', { ...withText, surveyId });
      }
    } catch (err) {
      this.logger.error(`Live tables submit hook failed: ${err}`);
    }
  }

  /** A response was deleted: record it for pull clients and notify. Never throws. */
  async onDeleted(surveyId: string, responseId: string): Promise<void> {
    try {
      const [row] = await this.query(
        `INSERT INTO deleted_responses (response_id, survey_id, deleted_at)
         VALUES ($1, $2, now())
         ON CONFLICT (response_id) DO UPDATE SET deleted_at = EXCLUDED.deleted_at
         RETURNING to_char(deleted_at, ${ISO}) AS "deletedAt"`,
        [responseId, surveyId],
      );
      this.emit(surveyId, 'response.deleted', {
        id: responseId,
        surveyId,
        deletedAt: row.deletedAt,
      });
    } catch (err) {
      this.logger.error(`Live tables delete hook failed: ${err}`);
    }
  }

  private async emit(surveyId: string, event: LiveEvent, data: object): Promise<void> {
    const subs = await this.query<{ id: string; target_url: string; secret: string }>(
      `SELECT id, target_url, secret FROM webhook_subscriptions
        WHERE survey_id = $1 AND $2 = ANY(events)`,
      [surveyId, event],
    );
    const body = JSON.stringify({ event, ...data });
    for (const sub of subs) {
      void this.deliver(sub.target_url, sub.secret, body);
    }
  }

  private async deliver(url: string, secret: string, body: string): Promise<void> {
    const signature = createHmac('sha256', secret).update(body).digest('hex');
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-qlarr-signature': `sha256=${signature}`,
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        // 410 Gone: the receiver dropped the hook (Zapier's convention).
        if (res.status === 410) {
          await this.query(`DELETE FROM webhook_subscriptions WHERE target_url = $1`, [url]);
          return;
        }
        if (res.ok) return;
        throw new Error(`HTTP ${res.status}`);
      } catch (err) {
        if (attempt >= RETRY_DELAYS_MS.length) {
          this.logger.warn(`Webhook to ${url} failed: ${err}`);
          return;
        }
        await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
      }
    }
  }
}

/**
 * A readable value as a plain string, for a sheet cell: lists are already
 * joined, a file upload becomes its file name, empty becomes "".
 */
function toText(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(toText).join(', ');
  if (typeof value === 'object') {
    const filename = (value as { filename?: unknown }).filename;
    return typeof filename === 'string' ? filename : JSON.stringify(value);
  }
  return String(value);
}
