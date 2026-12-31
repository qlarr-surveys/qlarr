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
 * Upgrades a saved design's survey JSON from version `n - 1` to `n`. The
 * backend re-validates through the engine after migrating, so changes that the
 * engine derives (generated instructions, the script) need no migration here.
 */
const MIGRATIONS: Record<number, (survey: Record<string, unknown>) => Record<string, unknown>> = {};

/** Whether a design saved with `from` needs migrating to the current version. */
export function needsMigration(from: number): boolean {
  return from < WEB_VERSION;
}

/** Applies every migration after `from`, in order. */
export function migrateDesign(
  survey: Record<string, unknown>,
  from: number,
): Record<string, unknown> {
  let migrated = survey;
  for (let v = from + 1; v <= WEB_VERSION; v++) {
    migrated = MIGRATIONS[v]?.(migrated) ?? migrated;
  }
  return migrated;
}

/** Whether a client on `clientVersion` can run a design saved with `designVersion`. */
export function canRun(designVersion: number, clientVersion: number): boolean {
  if (clientVersion >= designVersion) return true;
  return clientVersion >= (OLDEST_RUNNER[designVersion] ?? designVersion);
}
