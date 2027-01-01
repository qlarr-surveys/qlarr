// The web (renderer + engine) version a design was saved with. Bump WEB_VERSION
// whenever a change makes saved designs differ from what the current web would
// produce, or makes new designs unreadable by an older web (e.g. a new
// instruction the old engine doesn't know).

export const WEB_VERSION = 1;

/**
 * For each web version, the oldest web version that can still run the designs
 * it saves. Raise it to the new version when old clients can't read its output.
 */
const OLDEST_RUNNER: Record<number, number> = {
  1: 1,
};

/**
 * Upgrades a saved design's flat survey json from version `n - 1` to `n`, in
 * place, like the editor's mutations. The backend saves the result through the
 * engine, so changes that the engine derives (the script) need no migration.
 * Each must be idempotent: concurrent loads can re-run it on a migrated design.
 * Each must leave the response schema unchanged: stored responses depend on it,
 * and the backend refuses a migration that changes it.
 */
const MIGRATIONS: Record<number, (state: Record<string, unknown>) => void> = {};

/** Whether a design saved with `from` needs migrating to the current version. */
export function needsMigration(from: number): boolean {
  return from < WEB_VERSION;
}

/** Applies every migration after `from` to the flat survey json, in order. */
export function migrateDesign(state: Record<string, unknown>, from: number): void {
  for (let v = from + 1; v <= WEB_VERSION; v++) {
    MIGRATIONS[v]?.(state);
  }
}

/** Whether a client on `clientVersion` can run a design saved with `designVersion`. */
export function canRun(designVersion: number, clientVersion: number): boolean {
  if (clientVersion >= designVersion) return true;
  return clientVersion >= (OLDEST_RUNNER[designVersion] ?? designVersion);
}
