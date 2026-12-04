import { describe, it, expect, beforeEach } from 'vitest';
import { migrateStorageKey } from '../storageMigration';
import {
  STORAGE_KEY as SHORTCUTS_KEY,
  LEGACY_SENTRY_STORAGE_KEY,
  LEGACY_KEYBOARD_STORAGE_KEY,
} from '../../ui/shortcutManager';
import {
  LAYOUT_STORAGE_KEY,
  LEGACY_LAYOUT_STORAGE_KEY,
} from '../../ui/layoutPersistence';
import { SNAP_STORAGE_KEYS } from '../../layers/transformSnap';

describe('Storage Keys Migration Suite (Circe Storage Governance)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Key 1: Shortcuts Chain (sentry_keyboard_shortcuts -> sentry_shortcuts -> circe_shortcuts)', () => {
    it('handles fresh install (no keys present)', () => {
      migrateStorageKey(SHORTCUTS_KEY, [LEGACY_SENTRY_STORAGE_KEY, LEGACY_KEYBOARD_STORAGE_KEY]);
      expect(localStorage.getItem(SHORTCUTS_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_SENTRY_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_KEYBOARD_STORAGE_KEY)).toBeNull();
    });

    it('migrates from sentry_shortcuts when circe_shortcuts is absent', () => {
      const payload = JSON.stringify({ zoom: { key: 'Z', metaOrCtrl: false, shift: false, alt: false } });
      localStorage.setItem(LEGACY_SENTRY_STORAGE_KEY, payload);

      migrateStorageKey(SHORTCUTS_KEY, [LEGACY_SENTRY_STORAGE_KEY, LEGACY_KEYBOARD_STORAGE_KEY]);

      expect(localStorage.getItem(SHORTCUTS_KEY)).toBe(payload);
      expect(localStorage.getItem(LEGACY_SENTRY_STORAGE_KEY)).toBeNull();
    });

    it('migrates from sentry_keyboard_shortcuts when intermediate is absent', () => {
      const payload = JSON.stringify([{ id: 'zoom', binding: { key: 'Z' } }]);
      localStorage.setItem(LEGACY_KEYBOARD_STORAGE_KEY, payload);

      migrateStorageKey(SHORTCUTS_KEY, [LEGACY_SENTRY_STORAGE_KEY, LEGACY_KEYBOARD_STORAGE_KEY]);

      expect(localStorage.getItem(SHORTCUTS_KEY)).toBe(payload);
      expect(localStorage.getItem(LEGACY_KEYBOARD_STORAGE_KEY)).toBeNull();
    });

    it('never overwrites existing circe_shortcuts when legacy key is present', () => {
      const circePayload = JSON.stringify({ custom: true });
      const oldPayload = JSON.stringify({ old: true });
      localStorage.setItem(SHORTCUTS_KEY, circePayload);
      localStorage.setItem(LEGACY_SENTRY_STORAGE_KEY, oldPayload);

      migrateStorageKey(SHORTCUTS_KEY, [LEGACY_SENTRY_STORAGE_KEY, LEGACY_KEYBOARD_STORAGE_KEY]);

      expect(localStorage.getItem(SHORTCUTS_KEY)).toBe(circePayload);
      expect(localStorage.getItem(LEGACY_SENTRY_STORAGE_KEY)).toBeNull(); // cleans up stale old key
    });

    it('safely handles corrupt old value with validator', () => {
      localStorage.setItem(LEGACY_SENTRY_STORAGE_KEY, '{ broken-json');
      const validator = (raw: string) => {
        try {
          JSON.parse(raw);
          return true;
        } catch {
          return false;
        }
      };

      migrateStorageKey(SHORTCUTS_KEY, LEGACY_SENTRY_STORAGE_KEY, validator);

      expect(localStorage.getItem(SHORTCUTS_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_SENTRY_STORAGE_KEY)).toBeNull();
    });
  });

  describe('Key 2: Layout (sentry_layout_v1 -> circe_layout_v1)', () => {
    it('handles fresh install', () => {
      migrateStorageKey(LAYOUT_STORAGE_KEY, LEGACY_LAYOUT_STORAGE_KEY);
      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBeNull();
    });

    it('migrates old-key only', () => {
      const payload = JSON.stringify({ layersWidth: 320 });
      localStorage.setItem(LEGACY_LAYOUT_STORAGE_KEY, payload);

      migrateStorageKey(LAYOUT_STORAGE_KEY, LEGACY_LAYOUT_STORAGE_KEY);

      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe(payload);
      expect(localStorage.getItem(LEGACY_LAYOUT_STORAGE_KEY)).toBeNull();
    });

    it('preserves existing new key when both are present', () => {
      localStorage.setItem(LAYOUT_STORAGE_KEY, 'new_layout');
      localStorage.setItem(LEGACY_LAYOUT_STORAGE_KEY, 'old_layout');

      migrateStorageKey(LAYOUT_STORAGE_KEY, LEGACY_LAYOUT_STORAGE_KEY);

      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe('new_layout');
      expect(localStorage.getItem(LEGACY_LAYOUT_STORAGE_KEY)).toBeNull();
    });

    it('handles corrupt old value', () => {
      localStorage.setItem(LEGACY_LAYOUT_STORAGE_KEY, 'invalid-json');
      migrateStorageKey(LAYOUT_STORAGE_KEY, LEGACY_LAYOUT_STORAGE_KEY, (s) => s.startsWith('{'));

      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_LAYOUT_STORAGE_KEY)).toBeNull();
    });
  });

  describe('Keys 3 & 4: Transform Snap (enabled & config)', () => {
    it('migrates snap enabled from sentry to circe', () => {
      localStorage.setItem(SNAP_STORAGE_KEYS.LEGACY_ENABLED, 'true');
      migrateStorageKey(SNAP_STORAGE_KEYS.ENABLED, SNAP_STORAGE_KEYS.LEGACY_ENABLED);

      expect(localStorage.getItem(SNAP_STORAGE_KEYS.ENABLED)).toBe('true');
      expect(localStorage.getItem(SNAP_STORAGE_KEYS.LEGACY_ENABLED)).toBeNull();
    });

    it('migrates snap config from sentry to circe', () => {
      const config = JSON.stringify({ snapDistance: 10, snapToCenter: true });
      localStorage.setItem(SNAP_STORAGE_KEYS.LEGACY_CONFIG, config);
      migrateStorageKey(SNAP_STORAGE_KEYS.CONFIG, SNAP_STORAGE_KEYS.LEGACY_CONFIG);

      expect(localStorage.getItem(SNAP_STORAGE_KEYS.CONFIG)).toBe(config);
      expect(localStorage.getItem(SNAP_STORAGE_KEYS.LEGACY_CONFIG)).toBeNull();
    });

    it('preserves new snap keys when both exist', () => {
      localStorage.setItem(SNAP_STORAGE_KEYS.ENABLED, 'false');
      localStorage.setItem(SNAP_STORAGE_KEYS.LEGACY_ENABLED, 'true');

      migrateStorageKey(SNAP_STORAGE_KEYS.ENABLED, SNAP_STORAGE_KEYS.LEGACY_ENABLED);

      expect(localStorage.getItem(SNAP_STORAGE_KEYS.ENABLED)).toBe('false');
      expect(localStorage.getItem(SNAP_STORAGE_KEYS.LEGACY_ENABLED)).toBeNull();
    });

    it('handles corrupt snap config gracefully', () => {
      localStorage.setItem(SNAP_STORAGE_KEYS.LEGACY_CONFIG, 'corrupted');
      migrateStorageKey(SNAP_STORAGE_KEYS.CONFIG, SNAP_STORAGE_KEYS.LEGACY_CONFIG, (s) => s.startsWith('{'));

      expect(localStorage.getItem(SNAP_STORAGE_KEYS.CONFIG)).toBeNull();
      expect(localStorage.getItem(SNAP_STORAGE_KEYS.LEGACY_CONFIG)).toBeNull();
    });
  });

  describe('Key 5: User Presets (sentry_user_presets -> circe_user_presets)', () => {
    const PRESETS_KEY = 'circe_user_presets';
    const LEGACY_PRESETS_KEY = 'sentry_user_presets';

    it('handles fresh install', () => {
      migrateStorageKey(PRESETS_KEY, LEGACY_PRESETS_KEY);
      expect(localStorage.getItem(PRESETS_KEY)).toBeNull();
    });

    it('migrates user presets from old key', () => {
      const presets = JSON.stringify([{ id: 'p1', name: 'My Look', layers: [] }]);
      localStorage.setItem(LEGACY_PRESETS_KEY, presets);

      migrateStorageKey(PRESETS_KEY, LEGACY_PRESETS_KEY);

      expect(localStorage.getItem(PRESETS_KEY)).toBe(presets);
      expect(localStorage.getItem(LEGACY_PRESETS_KEY)).toBeNull();
    });

    it('preserves new presets when both exist', () => {
      localStorage.setItem(PRESETS_KEY, 'new_presets');
      localStorage.setItem(LEGACY_PRESETS_KEY, 'old_presets');

      migrateStorageKey(PRESETS_KEY, LEGACY_PRESETS_KEY);

      expect(localStorage.getItem(PRESETS_KEY)).toBe('new_presets');
      expect(localStorage.getItem(LEGACY_PRESETS_KEY)).toBeNull();
    });

    it('handles corrupt presets json safely', () => {
      localStorage.setItem(LEGACY_PRESETS_KEY, '[ bad json');
      migrateStorageKey(PRESETS_KEY, LEGACY_PRESETS_KEY, (s) => {
        try {
          return Array.isArray(JSON.parse(s));
        } catch {
          return false;
        }
      });

      expect(localStorage.getItem(PRESETS_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_PRESETS_KEY)).toBeNull();
    });
  });
});
