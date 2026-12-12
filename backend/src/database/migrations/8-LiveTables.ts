import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Live tables (throwaway prototype): API keys for the public API (each
 * limited to `survey_ids`, null meaning every survey), webhook subscriptions
 * (`api_key_id` null when an admin added it in the survey settings), and the
 * ids of deleted responses so pull clients can sync deletes.
 * `responses.received_at` is when the server saw the response submitted (an
 * offline upload's `submit_date` is the device's, possibly days earlier), so
 * pull clients' "since" cursor never skips a late upload.
 */
export class LiveTables0000000000008 implements MigrationInterface {
  name = 'LiveTables0000000000008';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE api_keys (
          id uuid NOT NULL,
          name text NOT NULL,
          prefix text NOT NULL,
          key_hash text NOT NULL,
          survey_ids uuid[],
          created_by uuid,
          created_at timestamp NOT NULL,
          last_used_at timestamp,
          CONSTRAINT api_keys_pkey PRIMARY KEY (id),
          CONSTRAINT api_keys_hash_key UNIQUE (key_hash)
      );

      CREATE TABLE webhook_subscriptions (
          id uuid NOT NULL,
          api_key_id uuid,
          survey_id uuid NOT NULL,
          target_url text NOT NULL,
          secret text NOT NULL,
          events text[] NOT NULL,
          created_at timestamp NOT NULL,
          CONSTRAINT webhook_subscriptions_pkey PRIMARY KEY (id),
          CONSTRAINT fk_webhook_api_key FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE,
          CONSTRAINT fk_webhook_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
      );

      CREATE TABLE deleted_responses (
          response_id uuid NOT NULL,
          survey_id uuid NOT NULL,
          deleted_at timestamp NOT NULL,
          CONSTRAINT deleted_responses_pkey PRIMARY KEY (response_id),
          CONSTRAINT fk_deleted_responses_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
      );
      CREATE INDEX deleted_responses_survey_idx ON deleted_responses (survey_id, deleted_at);

      ALTER TABLE responses ADD COLUMN received_at timestamp;
      UPDATE responses SET received_at = date_trunc('milliseconds', submit_date) WHERE submit_date IS NOT NULL;
      CREATE INDEX responses_received_at_idx ON responses (survey_id, received_at, id);

      CREATE FUNCTION set_response_received_at() RETURNS trigger
          LANGUAGE plpgsql
          AS $$
      BEGIN
          IF NEW.submit_date IS NOT NULL AND NEW.received_at IS NULL THEN
              NEW.received_at := date_trunc('milliseconds', now() AT TIME ZONE 'UTC');
          END IF;
          RETURN NEW;
      END;
      $$;
      CREATE TRIGGER trigger_set_response_received_at BEFORE INSERT OR UPDATE ON responses
          FOR EACH ROW EXECUTE FUNCTION set_response_received_at();
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TRIGGER IF EXISTS trigger_set_response_received_at ON responses;
      DROP FUNCTION IF EXISTS set_response_received_at();
      ALTER TABLE responses DROP COLUMN IF EXISTS received_at;
      DROP TABLE IF EXISTS deleted_responses;
      DROP TABLE IF EXISTS webhook_subscriptions;
      DROP TABLE IF EXISTS api_keys;
    `);
  }
}
