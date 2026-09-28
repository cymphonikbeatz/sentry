import { describe, it, expect } from 'vitest';
import { pcgHash2d, tpdfDitherTs } from '../displayPass';

describe('Integer Hash Reference Implementation (PCG-style 2D)', () => {
  it('is completely deterministic for identical inputs', () => {
    const h1 = pcgHash2d(42, 108);
    const h2 = pcgHash2d(42, 108);
    expect(h1).toBe(h2);
    expect(typeof h1).toBe('number');
    expect(h1).toBeGreaterThanOrEqual(0);
    expect(h1).toBeLessThanOrEqual(4294967295);
  });

  it('generates distinct avalanche outputs for neighboring coordinates', () => {
    const hA = pcgHash2d(100, 100);
    const hB = pcgHash2d(101, 100);
    const hC = pcgHash2d(100, 101);

    expect(hA).not.toBe(hB);
    expect(hA).not.toBe(hC);
    expect(hB).not.toBe(hC);
  });

  it('produces triangular-PDF dither centered near 0.0 with span within [-1/255, 1/255]', () => {
    const SAMPLES = 5000;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;

    for (let i = 0; i < SAMPLES; i++) {
      const d = tpdfDitherTs(i, i * 7 + 13);
      sum += d;
      if (d < min) min = d;
      if (d > max) max = d;
    }

    const mean = sum / SAMPLES;
    // Mean should be very close to 0
    expect(Math.abs(mean)).toBeLessThan(0.0005);
    // Boundaries should not exceed +/- 1 LSB (~1/255 = 0.00392)
    expect(min).toBeGreaterThanOrEqual(-1.0 / 255.0);
    expect(max).toBeLessThanOrEqual(1.0 / 255.0);
  });
});
