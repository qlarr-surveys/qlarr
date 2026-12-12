import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomUUID } from 'crypto';
import { DbContext } from '../../database/db-context';
import { EngineService } from '../../engine/engine.service';
import { CalculationsRepository } from '../calculations/calculations.repository';
import { DesignService } from '../design/design.service';
import { ExportColumn, ExportTableRow, exportTable } from '../responses/export-table';
import { dataTypeName, valueDataTypes } from '../responses/value-labels';

export type LiveEvent = 'response.submitted' | 'response.deleted';

/** A survey's export tables: DB values with code headers, text values with label headers. */
interface Tables {
  dataTypes: Record<string, unknown>;
  values: ReturnType<typeof exportTable>;
  text: ReturnType<typeof exportTable>;
}

type ResponseRow = ExportTableRow & { id: string };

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
    private readonly calculations: CalculationsRepository,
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
       VALUES ($1, $2, $3, $4, $5, $6, now() AT TIME ZONE 'UTC')`,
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
    // At most one write per key per minute, not one per request.
    await this.query(
      `UPDATE api_keys SET last_used_at = now() AT TIME ZONE 'UTC'
        WHERE id = $1
          AND (last_used_at IS NULL OR last_used_at < now() AT TIME ZONE 'UTC' - interval '1 minute')`,
      [row.id],
    );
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

  /**
   * The columns of a text-values export: each `.value` field's code, its export
   * header and type, then the calculations (type null).
   */
  async fields(surveyId: string) {
    const { dataTypes, text } = await this.tables(surveyId);
    return text.columns.map((c) => ({
      code: c.code,
      label: c.header,
      type: c.code.endsWith('.value')
        ? (dataTypeName(dataTypes[c.code.slice(0, -'.value'.length)]) ?? null)
        : null,
    }));
  }

  private async tables(surveyId: string): Promise<Tables> {
    const processed = await this.design.getProcessedSurvey(surveyId, true);
    const calculations = (await this.calculations.find(surveyId))?.calculations ?? [];
    const table = (textValues: boolean) =>
      exportTable(this.engine, processed.output, calculations, {
        textValues,
        textHeaders: textValues,
      });
    return {
      dataTypes: valueDataTypes(processed.output.schema),
      values: table(false),
      text: table(true),
    };
  }

  /**
   * Each response as its export rows, keyed by column code: `values` as a
   * DB-values export, `text` as a text-values one (flattened to strings).
   */
  private present(rows: ResponseRow[], t: Tables) {
    const byCode = (columns: ExportColumn[], cells: unknown[], map = (v: unknown) => v) =>
      Object.fromEntries(columns.map((c, i) => [c.code, map(cells[i])]));
    return rows.map(({ values, computations, ...meta }) => {
      const row = { values, computations, submitDate: meta.submitDate };
      return {
        ...meta,
        disqualified: values['Survey.disqualified'] ?? false,
        values: byCode(t.values.columns, t.values.cells(row)),
        text: byCode(t.text.columns, t.text.cells(row), toText),
      };
    });
  }

  /**
   * Submitted responses in the order the server received them, from `since`
   * (a `receivedAt`, inclusive). A client resuming from its last row passes
   * that row's `receivedAt` as `since` and its `id` as `after`, so rows sharing
   * one `receivedAt` are paged through, not repeated. With `latest`, the newest
   * `limit` instead (Zapier's sample data).
   */
  async submittedResponses(
    surveyId: string,
    since: string | undefined,
    after: string | undefined,
    limit: number,
    latest: boolean,
  ) {
    await this.assertSurvey(surveyId);
    const rows = await this.query<ResponseRow>(
      `SELECT ${this.responseColumns('r')}
         FROM responses r
        WHERE r.survey_id = $1 AND r.preview = false AND r.received_at IS NOT NULL
          AND ($2::timestamp IS NULL OR (r.received_at, r.id) > ($2::timestamp, $4::uuid))
        ORDER BY r.received_at ${latest ? 'DESC' : 'ASC'}, r.id
        LIMIT $3`,
      [
        surveyId,
        since ?? null,
        Math.min(Math.max(limit, 1), MAX_PAGE),
        // The nil uuid sorts before every id: without `after`, `since` is inclusive.
        after ?? '00000000-0000-0000-0000-000000000000',
      ],
    );
    if (!rows.length) return [];
    return this.present(rows, await this.tables(surveyId));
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
            ${t}.lang, COALESCE(${t}."values", '{}'::jsonb) AS "values",
            ${t}.computations`;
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
       VALUES ($1, $2, $3, $4, $5, $6, now() AT TIME ZONE 'UTC')`,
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
      const [response] = await this.query<ResponseRow>(
        `SELECT ${this.responseColumns('r')} FROM responses r WHERE r.id = $1`,
        [responseId],
      );
      if (response) {
        const [row] = this.present([response], await this.tables(surveyId));
        await this.emit(surveyId, 'response.submitted', { ...row, surveyId });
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
         VALUES ($1, $2, now() AT TIME ZONE 'UTC')
         ON CONFLICT (response_id) DO UPDATE SET deleted_at = EXCLUDED.deleted_at
         RETURNING to_char(deleted_at, ${ISO}) AS "deletedAt"`,
        [responseId, surveyId],
      );
      await this.emit(surveyId, 'response.deleted', {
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
      void this.deliver(sub.id, sub.target_url, sub.secret, body);
    }
  }

  private async deliver(id: string, url: string, secret: string, body: string): Promise<void> {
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
          await this.query(`DELETE FROM webhook_subscriptions WHERE id = $1`, [id]);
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
