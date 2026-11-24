/**
 * Storage Migration Utility for Circe
 *
 * Implements safe, atomic migration from legacy and Sentry storage keys to Circe keys:
 * - If the new key is absent and an old key exists, copy to the new key,
 *   verify the write, then delete the old key.
 * - Never overwrite an existing new key.
 * - Handles corrupted JSON gracefully with fallback defaults.
 */

export function migrateStorageKey(
  newKey: string,
  oldKeys: string | string[],
  validator?: (val: string) => boolean
): void {
  if (typeof localStorage === 'undefined') return;

  try {
    const existingNew = localStorage.getItem(newKey);
    if (existingNew !== null) {
      // New key already exists; never overwrite it, but clean up stale old keys
      const keys = Array.isArray(oldKeys) ? oldKeys : [oldKeys];
      for (const oldKey of keys) {
        if (oldKey !== newKey && localStorage.getItem(oldKey) !== null) {
          localStorage.removeItem(oldKey);
        }
      }
      return;
    }

    const keys = Array.isArray(oldKeys) ? oldKeys : [oldKeys];
    for (const oldKey of keys) {
      if (oldKey === newKey) continue;
      const rawOld = localStorage.getItem(oldKey);
      if (rawOld !== null) {
        // If validator is provided, ensure data is valid before migrating
        if (validator && !validator(rawOld)) {
          // Corrupted or invalid value: delete old key without migrating
          localStorage.removeItem(oldKey);
          continue;
        }

        // Copy to new key and verify write
        localStorage.setItem(newKey, rawOld);
        if (localStorage.getItem(newKey) === rawOld) {
          localStorage.removeItem(oldKey);
          // Successfully migrated from the highest priority old key
          break;
        }
      }
    }
  } catch {
    // Graceful fallback for quota exceeded or storage blocked
  }
}
