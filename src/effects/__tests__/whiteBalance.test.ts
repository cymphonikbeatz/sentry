import { describe, it, expect } from 'vitest';
import { computeChromaticAdaptationMatrix, kelvinToCieXy } from '../tone/whiteBalance';

describe('Task 5: White Balance Chromatic Adaptation', () => {
  it('6500K neutral temperature with tint 0 yields identity matrix within 1e-4', () => {
    const mat = computeChromaticAdaptationMatrix(6500, 0);

    // Diagonal elements should be ~1.0
    expect(mat[0]).toBeCloseTo(1.0, 4); // m00
    expect(mat[4]).toBeCloseTo(1.0, 4); // m11
    expect(mat[8]).toBeCloseTo(1.0, 4); // m22

    // Off-diagonal elements should be ~0.0
    expect(mat[1]).toBeCloseTo(0.0, 4);
    expect(mat[2]).toBeCloseTo(0.0, 4);
    expect(mat[3]).toBeCloseTo(0.0, 4);
    expect(mat[5]).toBeCloseTo(0.0, 4);
    expect(mat[6]).toBeCloseTo(0.0, 4);
    expect(mat[7]).toBeCloseTo(0.0, 4);
  });

  it('Planckian CIE xy coordinates accurately reflect incandescent vs daylight locus', () => {
    // 2856K (Standard Illuminant A - warm tungsten incandescent): x ~ 0.4476, y ~ 0.4074
    const xy2856 = kelvinToCieXy(2856);
    expect(xy2856.x).toBeCloseTo(0.447, 2);
    expect(xy2856.y).toBeCloseTo(0.407, 2);

    // 6504K (Standard Illuminant D65): x ~ 0.3127, y ~ 0.3290
    const xy6500 = kelvinToCieXy(6504);
    expect(xy6500.x).toBeCloseTo(0.313, 2);
    expect(xy6500.y).toBeCloseTo(0.329, 2);

    // 9300K (High color temp CRT / cool sky): x ~ 0.28, y ~ 0.30
    const xy9300 = kelvinToCieXy(9300);
    expect(xy9300.x).toBeLessThan(xy6500.x);
  });

  it('warmer temperature (e.g. 3200K incandescent) boosts blue channel and attenuates red to achieve white balance', () => {
    const mat = computeChromaticAdaptationMatrix(3200, 0);
    // When adapting from warm source to neutral D65:
    // Red gain (mat[0]) should be < 1.0 (attenuate red cast)
    // Blue gain (mat[8]) should be > 1.0 (boost cold blue)
    expect(mat[0]).toBeLessThan(1.0);
    expect(mat[8]).toBeGreaterThan(1.0);
  });

  it('cooler temperature (e.g. 9000K overcast) boosts red channel and attenuates blue to neutralize cold cast', () => {
    const mat = computeChromaticAdaptationMatrix(9000, 0);
    expect(mat[0]).toBeGreaterThan(1.0);
    expect(mat[8]).toBeLessThan(1.0);
  });
});
