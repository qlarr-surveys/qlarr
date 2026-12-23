import { Injectable } from '@nestjs/common';
import { DbContext } from '../../database/db-context';

/**
 * Data-access for the `auto_complete` table (the design-time editor's
 * uploaded value lists), plus the small survey-existence check the autocomplete
 * flows need. Single home for every `auto_complete` query: the design editor
 * (AutoCompleteService), resource upload (SurveyResourceService), and the
 * survey-lifecycle copies (clone/import/export). Resolves the repository per
 * call from the request-scoped manager.
 */
@Injectable()
export class AutoCompleteRepository {
  constructor(private readonly db: DbContext) {}

  async surveyExists(surveyId: string): Promise<boolean> {
    const rows = await this.db.manager.query(
      `SELECT 1 FROM surveys WHERE id = $1`,
      [surveyId],
    );
    return rows.length > 0;
  }

  /** The stored value list for a component (empty when none uploaded). */
  async getData(surveyId: string, componentId: string): Promise<string[]> {
    return (await this.newestData<string[]>(surveyId, componentId)) ?? [];
  }

  /**
   * Same `auto_complete` row, but `data` is an array of per-language objects
   * (`{ en: [...], de: [...] }`) rather than a flat string list.
   */
  async getHierarchicalData(
    surveyId: string,
    componentId: string,
  ): Promise<Array<Record<string, string[]>>> {
    const data = await this.newestData<unknown>(surveyId, componentId);
    return Array.isArray(data) ? data : [];
  }

  private async newestData<T>(
    surveyId: string,
    componentId: string,
  ): Promise<T | undefined> {
    const [row]: Array<{ data: T }> = await this.db.manager.query(
      `SELECT data FROM auto_complete WHERE survey_id = $1 AND component_id = $2
        ORDER BY uploaded_at DESC LIMIT 1`,
      [surveyId, componentId],
    );
    return row?.data;
  }

  /** A hierarchical autocomplete's rows by its resource filename (respondent search). */
  async getHierarchicalDataByFilename(
    surveyId: string,
    filename: string,
  ): Promise<Array<Record<string, string[]>>> {
    const [row]: Array<{ data: Array<Record<string, string[]>> }> =
      await this.db.manager.query(
        `SELECT data FROM auto_complete WHERE survey_id = $1 AND filename = $2`,
        [surveyId, filename],
      );
    return row && Array.isArray(row.data) ? row.data : [];
  }

  /**
   * Distinct values in a survey's autocomplete file matching the term. A survey
   * that can't be resolved is 404'd upstream before reaching here, so this
   * always runs against an existing survey.
   */
  async search(
    surveyId: string,
    filename: string,
    searchTerm: string,
    limit: number,
  ): Promise<string[]> {
    const rows: Array<{ match_value: string }> = await this.db.manager.query(
      `SELECT DISTINCT elem.value #>> '{}' AS match_value
         FROM auto_complete ac
         CROSS JOIN LATERAL jsonb_array_elements(ac.data) AS elem(value)
        WHERE ac.survey_id = $1
          AND ac.filename = $2
          AND elem.value #>> '{}' ILIKE '%' || $3 || '%'
        ORDER BY match_value
        LIMIT $4`,
      [surveyId, filename, searchTerm, limit],
    );
    return rows.map((r) => r.match_value);
  }

  /** Copy each component's newest autocomplete row from one survey to another (clone). */
  async copyToSurvey(sourceSurveyId: string, destSurveyId: string): Promise<void> {
    await this.db.manager.query(
      `INSERT INTO auto_complete (survey_id, component_id, data, filename, uploaded_at)
       SELECT DISTINCT ON (component_id) $2::uuid, component_id, data, filename, uploaded_at
         FROM auto_complete WHERE survey_id = $1
        ORDER BY component_id, uploaded_at DESC`,
      [sourceSurveyId, destSurveyId],
    );
  }

  /** Each component's newest autocomplete resource (code + filename) in a survey (export). */
  listResources(
    surveyId: string,
  ): Promise<Array<{ code: string; filename: string }>> {
    return this.db.manager.query(
      `SELECT DISTINCT ON (component_id) component_id AS code, filename
         FROM auto_complete WHERE survey_id = $1
        ORDER BY component_id, uploaded_at DESC`,
      [surveyId],
    );
  }

  async insert(
    surveyId: string,
    componentId: string,
    data: string,
    filename: string,
  ): Promise<void> {
    await this.db.manager.query(
      `INSERT INTO auto_complete (survey_id, component_id, data, filename)
       VALUES ($1, $2, $3::jsonb, $4)`,
      [surveyId, componentId, data, filename],
    );
  }

  async clock(): Promise<string> {
    const [row]: Array<{ now: string }> = await this.db.manager.query(
      `SELECT clock_timestamp()::timestamp::text AS now`,
    );
    return row.now;
  }

  async pruneUnpublished(
    surveyId: string,
    keep: string[],
    uploadedBefore: string,
  ): Promise<string[]> {
    await this.db.manager.query(
      `DELETE FROM auto_complete
        WHERE survey_id = $1
          AND NOT (filename = ANY($2::text[]))
          AND uploaded_at < $3::timestamp`,
      [surveyId, keep, uploadedBefore],
    );
    const rows: Array<{ filename: string }> = await this.db.manager.query(
      `SELECT filename FROM auto_complete WHERE survey_id = $1`,
      [surveyId],
    );
    return rows.map((r) => r.filename);
  }
}
