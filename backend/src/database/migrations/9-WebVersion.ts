import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The web version each design was saved with, so older designs can be migrated
 * and offline clients told whether they can run it. Existing designs are 1.
 */
export class WebVersion0000000000009 implements MigrationInterface {
  name = 'WebVersion0000000000009';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE versions ADD COLUMN web_version integer DEFAULT 1 NOT NULL;`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE versions DROP COLUMN web_version;`);
  }
}
