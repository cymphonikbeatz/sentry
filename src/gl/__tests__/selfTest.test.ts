import { describe, it, expect } from 'vitest';
import {
  refBlendNormal,
  refBlendMultiply,
  refBlendScreen,
  refBlendOverlay,
  refBlendLighten,
  refBlendSoftLight,
} from '../selfTest';
import { srgbToLinear, linearToSrgb } from '../../effects/registry';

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
});
