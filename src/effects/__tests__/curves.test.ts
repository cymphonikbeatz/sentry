import { describe, it, expect } from 'vitest';
import { createMonotonicSpline, bakeCurvesLut } from '../tone/curves';
import { CurvesParams } from '../../layers/types';

describe('Task 3: Curves Spline & LUT Generation', () => {
  it('monotonic spline perfectly evaluates identity line', () => {
    const spline = createMonotonicSpline([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    expect(spline(0.0)).toBeCloseTo(0.0, 5);
    expect(spline(0.25)).toBeCloseTo(0.25, 5);
    expect(spline(0.5)).toBeCloseTo(0.5, 5);
    expect(spline(0.75)).toBeCloseTo(0.75, 5);
    expect(spline(1.0)).toBeCloseTo(1.0, 5);
  });

  it('monotonic spline respects intermediate control points monotonically', () => {
    // S-curve contrast boost
    const spline = createMonotonicSpline([
      { x: 0.0, y: 0.0 },
      { x: 0.25, y: 0.15 },
      { x: 0.75, y: 0.85 },
      { x: 1.0, y: 1.0 },
    ]);

    expect(spline(0.25)).toBeCloseTo(0.15, 4);
    expect(spline(0.75)).toBeCloseTo(0.85, 4);

    // Monotonicity check: derivative must never be negative
    let prev = 0.0;
    for (let i = 0; i <= 100; i++) {
      const val = spline(i / 100);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });

  it('bakes a 256-entry RGBA LUT matching identity and channel adjustments', () => {
    const identityParams: CurvesParams = {
      kind: 'curves',
      master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      red: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    };

    const lut = bakeCurvesLut(identityParams);
    expect(lut.length).toBe(256 * 4);

    // Check first, middle, and last entries
    expect(lut[0]).toBe(0);     // R at 0
    expect(lut[1]).toBe(0);     // G at 0
    expect(lut[2]).toBe(0);     // B at 0
    expect(lut[3]).toBe(255);   // A

    expect(lut[128 * 4]).toBe(128);
    expect(lut[128 * 4 + 1]).toBe(128);
    expect(lut[128 * 4 + 2]).toBe(128);

    expect(lut[255 * 4]).toBe(255);
    expect(lut[255 * 4 + 1]).toBe(255);
    expect(lut[255 * 4 + 2]).toBe(255);
  });

  it('correctly isolates individual channel curve adjustments', () => {
    // Lift red channel only
    const redLiftParams: CurvesParams = {
      kind: 'curves',
      master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      red: [{ x: 0, y: 0.5 }, { x: 1, y: 1.0 }],
      green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    };

    const lut = bakeCurvesLut(redLiftParams);
    expect(lut[0]).toBe(128); // R lifted to ~0.5 (128)
    expect(lut[1]).toBe(0);   // G at 0
    expect(lut[2]).toBe(0);   // B at 0
  });
});
