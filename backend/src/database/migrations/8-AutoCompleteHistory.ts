import { MigrationInterface, QueryRunner } from 'typeorm';

export class AutoCompleteHistory0000000000008 implements MigrationInterface {
  name = 'AutoCompleteHistory0000000000008';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE auto_complete DROP CONSTRAINT uk_auto_complete_survey_component;
      ALTER TABLE auto_complete ADD COLUMN uploaded_at timestamp DEFAULT clock_timestamp() NOT NULL;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DELETE FROM auto_complete ac
       WHERE EXISTS (
         SELECT 1 FROM auto_complete newer
          WHERE newer.survey_id = ac.survey_id
            AND newer.component_id = ac.component_id
            AND newer.uploaded_at > ac.uploaded_at
       );
      ALTER TABLE auto_complete DROP COLUMN uploaded_at;
      ALTER TABLE auto_complete ADD CONSTRAINT uk_auto_complete_survey_component UNIQUE (survey_id, component_id);
    `);
  }
}
