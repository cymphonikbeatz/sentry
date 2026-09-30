import { describe, it, expect } from 'vitest';
import {
  refBlendNormal,
  refBlendMultiply,
  refBlendScreen,
  refBlendOverlay,
  refBlendLighten,
  refBlendSoftLight,
  refSplitTone,
  refThreshold,
} from '../selfTest';
import { srgbToLinear, linearToSrgb } from '../../effects/registry';
import { bakeCurvesLut } from '../../effects/tone/curves';
import { tsRgbToHsl, tsHslToRgb } from '../../effects/tone/hsl';
import { computeChromaticAdaptationMatrix } from '../../effects/tone/whiteBalance';

describe('GPU Reference Math & Blend Formulas', () => {
  it('sRGB to linear and linear to sRGB are reciprocal within precision limits', () => {
    for (let i = 0; i <= 255; i++) {
      const srgb = i / 255.0;
      const linear = srgbToLinear(srgb);
      const roundtrip = linearToSrgb(linear);
      expect(Math.abs(roundtrip - srgb)).toBeLessThan(1e-5);
    }
  });

  it('verifies standard boundary conditions of blend modes', () => {
    // Normal: always equals source
    expect(refBlendNormal(0.3, 0.7)).toBe(0.7);

    // Multiply: 0 is absorbent, 1 is neutral
    expect(refBlendMultiply(0.0, 0.8)).toBe(0.0);
    expect(refBlendMultiply(1.0, 0.8)).toBe(0.8);
    expect(refBlendMultiply(0.5, 0.5)).toBe(0.25);

    // Screen: 1 is absorbent, 0 is neutral
    expect(refBlendScreen(1.0, 0.4)).toBeCloseTo(1.0, 10);
    expect(refBlendScreen(0.0, 0.4)).toBeCloseTo(0.4, 10);
    expect(refBlendScreen(0.5, 0.5)).toBeCloseTo(0.75, 10);

    // Lighten: maximum
    expect(refBlendLighten(0.3, 0.7)).toBe(0.7);
    expect(refBlendLighten(0.9, 0.2)).toBe(0.9);

    // Overlay: 0.5 backdrop is neutral-ish
    expect(refBlendOverlay(0.5, 0.5)).toBe(0.5);

    // Soft Light: neutral at source = 0.5
    expect(refBlendSoftLight(0.4, 0.5)).toBeCloseTo(0.4, 5);
  });

  it('verifies refSplitTone formula behavior with zero strength and with lifted fade', () => {
    // Zero strength, zero fade: identity
    const [r0, g0, b0] = refSplitTone(0.2, 0.5, 0.8, {
      kind: 'split_tone',
      shadowColor: '#1c3a5e',
      highlightColor: '#ff7a3d',
      shadowStrength: 0.0,
      highlightStrength: 0.0,
      fade: 0.0,
    });
    expect(r0).toBeCloseTo(0.2, 5);
    expect(g0).toBeCloseTo(0.5, 5);
    expect(b0).toBeCloseTo(0.8, 5);

    // Pure black with 100% fade lifts to rgb(48, 42, 54)
    const [rf, gf, bf] = refSplitTone(0.0, 0.0, 0.0, {
      kind: 'split_tone',
      shadowColor: '#808080',
      highlightColor: '#808080',
      shadowStrength: 0.0,
      highlightStrength: 0.0,
      fade: 1.0,
    });
    // In sRGB, r = 48/255 = ~0.1882
    const srgbRf = linearToSrgb(rf);
    const srgbGf = linearToSrgb(gf);
    const srgbBf = linearToSrgb(bf);
    expect(srgbRf).toBeCloseTo(48 / 255, 3);
    expect(srgbGf).toBeCloseTo(42 / 255, 3);
    expect(srgbBf).toBeCloseTo(54 / 255, 3);
  });

  it('validates Curves, HSL, and White Balance references within <= 1/255 tolerance', () => {
    // 1. Curves identity
    const identityLut = bakeCurvesLut({
      kind: 'curves',
      master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      red: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    });
    for (let i = 0; i < 256; i++) {
      expect(identityLut[i * 4]).toBe(i);
      expect(identityLut[i * 4 + 1]).toBe(i);
      expect(identityLut[i * 4 + 2]).toBe(i);
    }

    // 2. HSL round-trip
    for (let i = 0; i <= 20; i++) {
      const v = i / 20.0;
      const [h, s, l] = tsRgbToHsl(v, 0.5, 1.0 - v);
      const [r, g, b] = tsHslToRgb(h, s, l);
      expect(Math.abs(r - v)).toBeLessThanOrEqual(1.0 / 255.0 + 1e-4);
      expect(Math.abs(g - 0.5)).toBeLessThanOrEqual(1.0 / 255.0 + 1e-4);
      expect(Math.abs(b - (1.0 - v))).toBeLessThanOrEqual(1.0 / 255.0 + 1e-4);
    }

    // 3. White balance at 6500K / Tint 0 is identity
    const wbMat = computeChromaticAdaptationMatrix(6500, 0);
    expect(wbMat[0]).toBeCloseTo(1.0, 4);
    expect(wbMat[4]).toBeCloseTo(1.0, 4);
    expect(wbMat[8]).toBeCloseTo(1.0, 4);

    // 4. Threshold reference math
    const below = refThreshold(0.1, 0.1, 0.1, 0.5, false, [1, 1, 1], [0, 0, 0]);
    expect(below).toEqual([0, 0, 0]);
    const above = refThreshold(0.9, 0.9, 0.9, 0.5, false, [1, 1, 1], [0, 0, 0]);
    expect(above).toEqual([1, 1, 1]);
    const inverted = refThreshold(0.9, 0.9, 0.9, 0.5, true, [1, 1, 1], [0, 0, 0]);
    expect(inverted).toEqual([0, 0, 0]);
  });
});
