/**
 * Pure functions for Free Transform discrete snapping (rotation, move, scale).
 *
 * All functions in this file are pure with zero DOM or store access.
 * Snap increments are in source-image units, ensuring 100% zoom independence.
 */

export interface SnapConfig {
  /** Rotation increment in degrees: [1, 90], default 15 */
  rotationStep: number;
  /** Move grid size in source-image pixels: [1, 100], default 10 */
  gridSize: number;
  /** Scale factor increment in percent: [1, 25], default 5 */
  scaleStep: number;
}

export const DEFAULT_SNAP_CONFIG: Readonly<SnapConfig> = {
  rotationStep: 15,
  gridSize: 10,
  scaleStep: 5,
};

export const DEFAULT_SNAP_ENABLED = false;

import { migrateStorageKey } from '../utils/storageMigration';

export const SNAP_STORAGE_KEYS = {
  ENABLED: 'circe_transform_snap_enabled',
  CONFIG: 'circe_transform_snap_config',
  LEGACY_ENABLED: 'sentry_transform_snap_enabled',
  LEGACY_CONFIG: 'sentry_transform_snap_config',
} as const;

/**
 * Normalizes an angle into [-180, 180] degrees.
 * Seamlessly handles wrap-around without jumping.
 */
export function normalizeAngle(angleDeg: number): number {
  if (typeof angleDeg !== 'number' || isNaN(angleDeg)) return 0;
  let a = angleDeg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return Object.is(a, -0) ? 0 : a;
}

/**
 * Clamps rotation step to valid range [1, 90] degrees.
 */
export function clampRotationStep(step: number): number {
  if (typeof step !== 'number' || isNaN(step)) return DEFAULT_SNAP_CONFIG.rotationStep;
  return Math.max(1, Math.min(90, Math.round(step)));
}

/**
 * Clamps grid size to valid range [1, 100] source-image pixels.
 */
export function clampGridSize(grid: number): number {
  if (typeof grid !== 'number' || isNaN(grid)) return DEFAULT_SNAP_CONFIG.gridSize;
  return Math.max(1, Math.min(100, Math.round(grid)));
}

/**
 * Clamps scale step to valid range [1, 25] percent.
 */
export function clampScaleStep(step: number): number {
  if (typeof step !== 'number' || isNaN(step)) return DEFAULT_SNAP_CONFIG.scaleStep;
  return Math.max(1, Math.min(25, Math.round(step)));
}

/**
 * Snaps an absolute angle to the nearest multiple of stepDeg.
 * Rounding: Uses Math.round, meaning halfway values round towards +infinity (round half-up).
 * Wrap-around: Wraps into [-180, 180] degrees without angle boundary jumps.
 */
export function snapAngle(angleDeg: number, stepDeg: number): number {
  const step = clampRotationStep(stepDeg);
  const normalized = normalizeAngle(angleDeg);
  const steps = Math.round(normalized / step);
  let snapped = steps * step;
  if (snapped > 180) snapped -= 360;
  if (snapped <= -180) snapped += 360;
  // Canonicalize -180 to 180 for rotation consistency
  if (snapped === -180) snapped = 180;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/**
 * Snaps a 2D position in source-image pixels to the nearest grid step.
 *
 * GRID ORIGIN:
 * The move grid is strictly anchored to the SOURCE-IMAGE TOP-LEFT CORNER (0, 0),
 * NOT the image center. Grid lines fall at exact multiples of `gridSize`:
 *   x = k * gridSize, y = m * gridSize (where k, m are integers).
 *
 * Reference point: Layer center in source-image pixels.
 * For an odd-dimensioned image (e.g. 4001 x 3001 px), the image center is at
 * (2000.5, 1500.5). With default gridSize = 10 px, the center snaps to
 * (2000.0, 1500.0) or (2010.0, 1500.0), maintaining alignment to the source grid.
 *
 * Rounding: Uses Math.round (round half-up).
 */
export function snapPosition(
  point: { x: number; y: number },
  gridSize: number
): { x: number; y: number } {
  const grid = clampGridSize(gridSize);
  const px = typeof point?.x === 'number' && !isNaN(point.x) ? point.x : 0;
  const py = typeof point?.y === 'number' && !isNaN(point.y) ? point.y : 0;

  const sx = Math.round(px / grid) * grid;
  const sy = Math.round(py / grid) * grid;

  return {
    x: Object.is(sx, -0) ? 0 : sx,
    y: Object.is(sy, -0) ? 0 : sy,
  };
}

/**
 * Snaps a scale factor (e.g. 1.0, 1.05) to discrete steps.
 * Step can be specified in percent (e.g. 5 for 5%) or decimal (e.g. 0.05).
 * Output is guaranteed to be an exact multiple without floating-point precision error.
 * Minimum scale factor clamped to 0.05, maximum to 10.0.
 */
export function snapScale(scale: number, step: number): number {
  const s = typeof scale === 'number' && !isNaN(scale) ? scale : 1.0;
  // If step >= 1, assume percent (e.g. 5 -> 5%, 1 -> 1%), else decimal (0.05 -> 5%)
  const percent = step >= 1 ? step : step * 100;
  const clampedPercent = clampScaleStep(percent);

  // Scaling to fixed integer precision (10000) completely prevents IEEE-754
  // representation inaccuracies (e.g. 1.025 * 100 is 102.49999999999999).
  const scaleScaled = Math.round(s * 10000);
  const stepScaled = Math.round(clampedPercent * 100);
  const stepsCount = Math.round(scaleScaled / stepScaled);
  const validSteps = Math.max(1, stepsCount);
  const snapped = (validSteps * clampedPercent) / 100;
  return Math.min(10.0, Math.max(0.05, Math.round(snapped * 10000) / 10000));
}

/**
 * Checks whether discrete snapping is active for the current interaction,
 * accounting for the persistent toggle state and the temporary Alt/Option modifier inversion.
 */
export function isSnapActive(
  snapToggle: boolean,
  modifiers: { altKey: boolean }
): boolean {
  return modifiers.altKey ? !snapToggle : snapToggle;
}

/**
 * Resolves rotation angle for an interaction.
 *
 * Conflict Resolution (Shift vs Alt):
 * - Shift explicitly forces 15° rotation snap (Photoshop parity), regardless of toggle or Alt.
 * - If Shift is not held, Alt temporarily inverts the snap toggle (continuous -> discrete or discrete -> continuous).
 * - When discrete snapping is active, angles snap to config.rotationStep.
 */
export function resolveRotationAngle(
  rawAngleDeg: number,
  snapToggle: boolean,
  modifiers: { altKey: boolean; shiftKey: boolean },
  config: SnapConfig
): { angle: number; isSnapped: boolean } {
  if (modifiers.shiftKey) {
    return {
      angle: snapAngle(rawAngleDeg, 15),
      isSnapped: true,
    };
  }

  const active = isSnapActive(snapToggle, modifiers);
  if (active) {
    return {
      angle: snapAngle(rawAngleDeg, config.rotationStep),
      isSnapped: true,
    };
  }

  return {
    angle: parseFloat(normalizeAngle(rawAngleDeg).toFixed(2)),
    isSnapped: false,
  };
}

/**
 * Resolves layer center position in source-image pixels during move drag.
 */
export function resolveMovePosition(
  rawCenterSourcePx: { x: number; y: number },
  snapToggle: boolean,
  modifiers: { altKey: boolean },
  config: SnapConfig
): { position: { x: number; y: number }; isSnapped: boolean } {
  const active = isSnapActive(snapToggle, modifiers);
  if (active) {
    return {
      position: snapPosition(rawCenterSourcePx, config.gridSize),
      isSnapped: true,
    };
  }

  return {
    position: {
      x: Object.is(rawCenterSourcePx.x, -0) ? 0 : rawCenterSourcePx.x,
      y: Object.is(rawCenterSourcePx.y, -0) ? 0 : rawCenterSourcePx.y,
    },
    isSnapped: false,
  };
}

/**
 * Resolves scale factor during transform scaling.
 */
export function resolveScale(
  rawScale: number,
  snapToggle: boolean,
  modifiers: { altKey: boolean },
  config: SnapConfig
): { scale: number; isSnapped: boolean } {
  const active = isSnapActive(snapToggle, modifiers);
  if (active) {
    return {
      scale: snapScale(rawScale, config.scaleStep),
      isSnapped: true,
    };
  }

  const clamped = Math.max(0.05, Math.min(10.0, rawScale));
  return {
    scale: parseFloat(clamped.toFixed(3)),
    isSnapped: false,
  };
}

/**
 * Safely loads snap settings from localStorage with robust error handling
 * and strict validation of all bounds and types.
 */
export function loadSnapSettings(): { enabled: boolean; config: SnapConfig } {
  let enabled = DEFAULT_SNAP_ENABLED;
  let config: SnapConfig = { ...DEFAULT_SNAP_CONFIG };

  try {
    if (typeof localStorage !== 'undefined') {
      migrateStorageKey(SNAP_STORAGE_KEYS.ENABLED, SNAP_STORAGE_KEYS.LEGACY_ENABLED);
      migrateStorageKey(SNAP_STORAGE_KEYS.CONFIG, SNAP_STORAGE_KEYS.LEGACY_CONFIG);
      const storedEnabled = localStorage.getItem(SNAP_STORAGE_KEYS.ENABLED);
      if (storedEnabled !== null) {
        enabled = storedEnabled === 'true';
      }

      const storedConfig = localStorage.getItem(SNAP_STORAGE_KEYS.CONFIG);
      if (storedConfig) {
        const parsed = JSON.parse(storedConfig);
        if (parsed && typeof parsed === 'object') {
          config = {
            rotationStep: clampRotationStep(parsed.rotationStep),
            gridSize: clampGridSize(parsed.gridSize),
            scaleStep: clampScaleStep(parsed.scaleStep),
          };
        }
      }
    }
  } catch {
    // Fall back to safe defaults on any storage error or corrupted JSON
    enabled = DEFAULT_SNAP_ENABLED;
    config = { ...DEFAULT_SNAP_CONFIG };
  }

  return { enabled, config };
}

/**
 * Safely saves snap settings to localStorage.
 */
export function saveSnapSettings(enabled: boolean, config: SnapConfig): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SNAP_STORAGE_KEYS.ENABLED, String(Boolean(enabled)));
      const validated: SnapConfig = {
        rotationStep: clampRotationStep(config.rotationStep),
        gridSize: clampGridSize(config.gridSize),
        scaleStep: clampScaleStep(config.scaleStep),
      };
      localStorage.setItem(SNAP_STORAGE_KEYS.CONFIG, JSON.stringify(validated));
    }
  } catch {
    // Ignore private browsing or quota errors
  }
}
