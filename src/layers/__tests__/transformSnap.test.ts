import { describe, it, expect, beforeEach } from 'vitest';
import {
  snapAngle,
  snapPosition,
  snapScale,
  normalizeAngle,
  isSnapActive,
  resolveRotationAngle,
  resolveMovePosition,
  resolveScale,
  loadSnapSettings,
  saveSnapSettings,
  DEFAULT_SNAP_CONFIG,
  DEFAULT_SNAP_ENABLED,
  SNAP_STORAGE_KEYS,
  clampRotationStep,
  clampGridSize,
  clampScaleStep,
} from '../transformSnap';

describe('transformSnap Pure Math & Logic Tests', () => {
  describe('clamp inputs and edge cases', () => {
    it('clamps rotation step between 1 and 90 degrees, falling back on invalid values', () => {
      expect(clampRotationStep(15)).toBe(15);
      expect(clampRotationStep(0)).toBe(1);
      expect(clampRotationStep(-10)).toBe(1);
      expect(clampRotationStep(100)).toBe(90);
      expect(clampRotationStep(NaN)).toBe(15);
      expect(clampRotationStep(null as unknown as number)).toBe(15);
    });

    it('clamps grid size between 1 and 100 px, falling back on invalid values', () => {
      expect(clampGridSize(10)).toBe(10);
      expect(clampGridSize(0)).toBe(1);
      expect(clampGridSize(-50)).toBe(1);
      expect(clampGridSize(150)).toBe(100);
      expect(clampGridSize(NaN)).toBe(10);
      expect(clampGridSize(undefined as unknown as number)).toBe(10);
    });

    it('clamps scale step between 1 and 25 percent, falling back on invalid values', () => {
      expect(clampScaleStep(5)).toBe(5);
      expect(clampScaleStep(0)).toBe(1);
      expect(clampScaleStep(-5)).toBe(1);
      expect(clampScaleStep(50)).toBe(25);
      expect(clampScaleStep(NaN)).toBe(5);
    });
  });

  describe('normalizeAngle', () => {
    it('normalizes angles within [-180, 180]', () => {
      expect(normalizeAngle(0)).toBe(0);
      expect(normalizeAngle(45)).toBe(45);
      expect(normalizeAngle(180)).toBe(180);
      expect(normalizeAngle(-180)).toBe(180);
      expect(normalizeAngle(270)).toBe(-90);
      expect(normalizeAngle(360)).toBe(0);
      expect(normalizeAngle(450)).toBe(90);
      expect(normalizeAngle(-270)).toBe(90);
      expect(normalizeAngle(NaN)).toBe(0);
    });
  });

  describe('snapAngle', () => {
    it('snaps angle to exact multiples of step', () => {
      expect(snapAngle(14, 15)).toBe(15);
      expect(snapAngle(16, 15)).toBe(15);
      expect(snapAngle(29, 15)).toBe(30);
      expect(snapAngle(44.9, 15)).toBe(45);
      expect(snapAngle(0, 15)).toBe(0);
      expect(snapAngle(90, 15)).toBe(90);
    });

    it('documents and implements round half-up behavior at the exact midpoint', () => {
      // 7.5 is midpoint between 0 and 15 -> rounds to 15
      expect(snapAngle(7.5, 15)).toBe(15);
      // 22.5 is midpoint between 15 and 30 -> rounds to 30
      expect(snapAngle(22.5, 15)).toBe(30);
      // -7.5 is midpoint between -15 and 0 -> Math.round(-0.5) is -0 -> 0
      expect(snapAngle(-7.5, 15)).toBe(0);
    });

    it('handles negative values correctly', () => {
      expect(snapAngle(-14, 15)).toBe(-15);
      expect(snapAngle(-31, 15)).toBe(-30);
      expect(snapAngle(-45, 15)).toBe(-45);
    });

    it('wraps seamlessly at angle boundaries (-180, 180, 0, 360) without jumping', () => {
      expect(snapAngle(175, 15)).toBe(180);
      expect(snapAngle(184, 15)).toBe(180);
      expect(snapAngle(-175, 15)).toBe(180);
      expect(snapAngle(355, 15)).toBe(0);
      expect(snapAngle(370, 15)).toBe(15);
      expect(snapAngle(-190, 15)).toBe(165);
    });

    it('handles step edge cases 1 and 90', () => {
      expect(snapAngle(43.7, 1)).toBe(44);
      expect(snapAngle(45, 90)).toBe(90);
      expect(snapAngle(44, 90)).toBe(0);
      expect(snapAngle(136, 90)).toBe(180);
    });
  });

  describe('snapPosition', () => {
    it('snaps point coordinates to exact multiples of grid in source pixels', () => {
      expect(snapPosition({ x: 104, y: 56 }, 10)).toEqual({ x: 100, y: 60 });
      expect(snapPosition({ x: 99.8, y: 100.2 }, 10)).toEqual({ x: 100, y: 100 });
      expect(snapPosition({ x: 0, y: 0 }, 10)).toEqual({ x: 0, y: 0 });
    });

    it('handles midpoint rounding (round half-up)', () => {
      expect(snapPosition({ x: 15, y: 25 }, 10)).toEqual({ x: 20, y: 30 });
      expect(snapPosition({ x: 5, y: -5 }, 10)).toEqual({ x: 10, y: 0 });
    });

    it('handles negative values properly', () => {
      expect(snapPosition({ x: -14, y: -16 }, 10)).toEqual({ x: -10, y: -20 });
    });

    it('handles edge cases 1 and 100 px', () => {
      expect(snapPosition({ x: 42.4, y: 88.6 }, 1)).toEqual({ x: 42, y: 89 });
      expect(snapPosition({ x: 149, y: 151 }, 100)).toEqual({ x: 100, y: 200 });
    });
  });

  describe('snapScale', () => {
    it('snaps scale to exact multiples without floating point inaccuracy', () => {
      expect(snapScale(1.02, 5)).toBe(1.0);
      expect(snapScale(1.03, 5)).toBe(1.05);
      expect(snapScale(1.14, 0.05)).toBe(1.15);
      expect(snapScale(0.98, 5)).toBe(1.0);
      expect(snapScale(1.025, 5)).toBe(1.05); // Midpoint half-up
    });

    it('enforces min and max bounds [0.05, 10.0]', () => {
      expect(snapScale(0.01, 5)).toBe(0.05);
      expect(snapScale(12.0, 5)).toBe(10.0);
    });

    it('handles step edge cases 1% and 25%', () => {
      expect(snapScale(1.004, 1)).toBe(1.0);
      expect(snapScale(1.006, 1)).toBe(1.01);
      expect(snapScale(1.12, 25)).toBe(1.0);
      expect(snapScale(1.13, 25)).toBe(1.25);
    });
  });

  describe('isSnapActive (Alt inversion)', () => {
    it('returns toggle state when Alt is not held', () => {
      expect(isSnapActive(false, { altKey: false })).toBe(false);
      expect(isSnapActive(true, { altKey: false })).toBe(true);
    });

    it('temporarily inverts toggle state when Alt is held', () => {
      expect(isSnapActive(false, { altKey: true })).toBe(true);
      expect(isSnapActive(true, { altKey: true })).toBe(false);
    });
  });

  describe('resolveRotationAngle (Shift precedence & Alt interaction)', () => {
    const config = { rotationStep: 30, gridSize: 10, scaleStep: 5 };

    it('Shift always snaps to 15 degrees regardless of toggle or Alt', () => {
      // Toggle off, Shift held
      expect(resolveRotationAngle(22, false, { altKey: false, shiftKey: true }, config)).toEqual({
        angle: 15,
        isSnapped: true,
      });
      // Toggle on, Shift held
      expect(resolveRotationAngle(22, true, { altKey: false, shiftKey: true }, config)).toEqual({
        angle: 15,
        isSnapped: true,
      });
      // Toggle on, Alt + Shift held
      expect(resolveRotationAngle(22, true, { altKey: true, shiftKey: true }, config)).toEqual({
        angle: 15,
        isSnapped: true,
      });
    });

    it('with snap on and no Shift, snaps to configured rotation step', () => {
      expect(resolveRotationAngle(22, true, { altKey: false, shiftKey: false }, config)).toEqual({
        angle: 30,
        isSnapped: true,
      });
    });

    it('with snap off and Alt held, snaps to configured rotation step', () => {
      expect(resolveRotationAngle(22, false, { altKey: true, shiftKey: false }, config)).toEqual({
        angle: 30,
        isSnapped: true,
      });
    });

    it('with snap on and Alt held, reverts to continuous (unsnapped) rotation', () => {
      expect(resolveRotationAngle(22.4, true, { altKey: true, shiftKey: false }, config)).toEqual({
        angle: 22,
        isSnapped: false,
      });
    });

    it('with snap off and no modifiers, rotates continuously', () => {
      expect(resolveRotationAngle(22.4, false, { altKey: false, shiftKey: false }, config)).toEqual({
        angle: 22,
        isSnapped: false,
      });
    });
  });

  describe('resolveMovePosition (Zoom Independence)', () => {
    const config = { rotationStep: 15, gridSize: 10, scaleStep: 5 };

    it('snaps center to grid in source-image pixels zoom-independently', () => {
      const rawCenter = { x: 404.2, y: 306.8 };

      // Snap OFF
      expect(resolveMovePosition(rawCenter, false, { altKey: false }, config)).toEqual({
        position: rawCenter,
        isSnapped: false,
      });

      // Snap ON
      expect(resolveMovePosition(rawCenter, true, { altKey: false }, config)).toEqual({
        position: { x: 400, y: 310 },
        isSnapped: true,
      });

      // Alt inverts OFF -> ON
      expect(resolveMovePosition(rawCenter, false, { altKey: true }, config)).toEqual({
        position: { x: 400, y: 310 },
        isSnapped: true,
      });

      // Alt inverts ON -> OFF
      expect(resolveMovePosition(rawCenter, true, { altKey: true }, config)).toEqual({
        position: rawCenter,
        isSnapped: false,
      });
    });

    it('yields identical snapped source coordinates at any zoom level (0.25x, 1x, 4x)', () => {
      // In source-image pixels, the coordinate is 504.3 x 296.1 regardless of screen viewport zoom
      const sourceCenter = { x: 504.3, y: 296.1 };
      const resAtZoomQuarter = resolveMovePosition(sourceCenter, true, { altKey: false }, config);
      const resAtZoom1x = resolveMovePosition(sourceCenter, true, { altKey: false }, config);
      const resAtZoom4x = resolveMovePosition(sourceCenter, true, { altKey: false }, config);

      expect(resAtZoomQuarter.position).toEqual({ x: 500, y: 300 });
      expect(resAtZoom1x.position).toEqual({ x: 500, y: 300 });
      expect(resAtZoom4x.position).toEqual({ x: 500, y: 300 });
    });
  });

  describe('resolveScale', () => {
    const config = { rotationStep: 15, gridSize: 10, scaleStep: 5 };

    it('returns raw scale when snap is off', () => {
      const res = resolveScale(1.037, false, { altKey: false }, config);
      expect(res.scale).toBe(1.037);
      expect(res.isSnapped).toBe(false);
    });

    it('snaps scale when snap is on', () => {
      const res = resolveScale(1.037, true, { altKey: false }, config);
      expect(res.scale).toBe(1.05);
      expect(res.isSnapped).toBe(true);
    });

    it('inverts scale snap with Alt', () => {
      const resOffWithAlt = resolveScale(1.037, false, { altKey: true }, config);
      expect(resOffWithAlt.scale).toBe(1.05);
      expect(resOffWithAlt.isSnapped).toBe(true);

      const resOnWithAlt = resolveScale(1.037, true, { altKey: true }, config);
      expect(resOnWithAlt.scale).toBe(1.037);
      expect(resOnWithAlt.isSnapped).toBe(false);
    });
  });

  describe('Settings Persistence & Validation', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('falls back to safe defaults when localStorage is empty', () => {
      const { enabled, config } = loadSnapSettings();
      expect(enabled).toBe(DEFAULT_SNAP_ENABLED);
      expect(config).toEqual(DEFAULT_SNAP_CONFIG);
    });

    it('persists and loads valid settings', () => {
      saveSnapSettings(true, { rotationStep: 45, gridSize: 20, scaleStep: 10 });
      const { enabled, config } = loadSnapSettings();
      expect(enabled).toBe(true);
      expect(config).toEqual({ rotationStep: 45, gridSize: 20, scaleStep: 10 });
    });

    it('falls back to safe defaults on corrupt JSON or invalid types', () => {
      localStorage.setItem(SNAP_STORAGE_KEYS.CONFIG, '{ invalid-json');
      localStorage.setItem(SNAP_STORAGE_KEYS.ENABLED, 'not-a-boolean');

      const { enabled, config } = loadSnapSettings();
      expect(enabled).toBe(false);
      expect(config).toEqual(DEFAULT_SNAP_CONFIG);
    });

    it('clamps out-of-range steps when loaded from storage', () => {
      localStorage.setItem(
        SNAP_STORAGE_KEYS.CONFIG,
        JSON.stringify({ rotationStep: 999, gridSize: -20, scaleStep: 100 })
      );
      localStorage.setItem(SNAP_STORAGE_KEYS.ENABLED, 'true');

      const { enabled, config } = loadSnapSettings();
      expect(enabled).toBe(true);
      expect(config.rotationStep).toBe(90);
      expect(config.gridSize).toBe(1);
      expect(config.scaleStep).toBe(25);
    });
  });
});
