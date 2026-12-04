import { StackPreset, PresetLayer } from './types';
import { layerStore } from '../layers/store';
import { generateId } from '../layers/ops';

import { migrateStorageKey } from '../utils/storageMigration';

const STORAGE_KEY = 'circe_user_presets';
const LEGACY_STORAGE_KEY = 'sentry_user_presets';

let cachedPresets: StackPreset[] | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const cb of listeners) {
    cb();
  }
}

/**
 * Loads all user-saved presets from localStorage.
 */
export function getUserPresets(): StackPreset[] {
  if (cachedPresets !== null) {
    return cachedPresets;
  }

  try {
    migrateStorageKey(STORAGE_KEY, LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedPresets = [];
      return cachedPresets;
    }
    const parsed = JSON.parse(raw);
    cachedPresets = Array.isArray(parsed) ? parsed : [];
    return cachedPresets;
  } catch (err) {
    console.error('Failed to load user presets from localStorage:', err);
    cachedPresets = [];
    return cachedPresets;
  }
}

/**
 * Saves presets array to localStorage and notifies listeners.
 */
function persistUserPresets(presets: StackPreset[]): void {
  cachedPresets = presets;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch (err) {
    console.error('Failed to save user presets to localStorage:', err);
  }
  notify();
}

/**
 * Saves current stack as a new named preset.
 */
export function saveCurrentStackAsPreset(name: string, description?: string): StackPreset {
  const currentLayers = layerStore.getState().layers;
  const nonBgLayers = currentLayers.slice(1);

  const presetLayers: PresetLayer[] = nonBgLayers.map((l) => ({
    type: l.type,
    effectId: l.effectId,
    name: l.name,
    visible: l.visible,
    opacity: l.opacity,
    blendMode: l.blendMode,
    params: { ...l.params },
    seed: l.seed,
    mask: l.mask,
  }));

  const newPreset: StackPreset = {
    id: 'user_preset_' + generateId(),
    name: name.trim() || 'Custom Preset',
    description: description?.trim() || `${presetLayers.length} layers • Saved ${new Date().toLocaleDateString()}`,
    layers: presetLayers,
    isUserPreset: true,
  };

  const list = getUserPresets();
  persistUserPresets([newPreset, ...list]);
  return newPreset;
}

/**
 * Renames an existing user preset.
 */
export function renameUserPreset(id: string, newName: string): void {
  const trimmed = newName.trim();
  if (!trimmed) return;

  const list = getUserPresets().map((p) =>
    p.id === id ? { ...p, name: trimmed } : p
  );
  persistUserPresets(list);
}

/**
 * Deletes a user preset by ID.
 */
export function deleteUserPreset(id: string): void {
  const list = getUserPresets().filter((p) => p.id !== id);
  persistUserPresets(list);
}

/**
 * Subscribes to user preset changes.
 */
export function subscribeUserPresets(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
