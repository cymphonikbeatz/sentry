import { describe, it, expect } from 'vitest';
import {
  generateBayerMatrix,
  getNormalizedBayerData,
  getBayerThreshold,
  posterizeLevel,
  posterizeRgb,
  orderedDitherValue,
  evaluateHeatmapRamp,
  DEFAULT_THERMAL_STOPS,
  hash2d,
} from '../pixel/math';

describe('Phase 6: Pixel & Quantization Math Engine', () => {
  describe('Bayer Matrix Generation', () => {
    it('generates correct 2x2 Bayer matrix', () => {
      const b2 = generateBayerMatrix(2);
      expect(b2).toEqual([
        [0, 2],
        [3, 1],
      ]);
    });

    it('generates correct 4x4 Bayer matrix with all values 0..15', () => {
      const b4 = generateBayerMatrix(4);
      expect(b4.length).toBe(4);
      expect(b4[0].length).toBe(4);

      // Expected 4x4 standard Bayer matrix
      expect(b4).toEqual([
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
      ]);

      // Check all 0..15 values are present exactly once
      const flat = b4.flat().sort((a, b) => a - b);
      expect(flat).toEqual(Array.from({ length: 16 }, (_, i) => i));
    });

    it('generates correct 8x8 Bayer matrix with all values 0..63', () => {
      const b8 = generateBayerMatrix(8);
      expect(b8.length).toBe(8);
      expect(b8[0].length).toBe(8);

      const flat = b8.flat().sort((a, b) => a - b);
      expect(flat).toEqual(Array.from({ length: 64 }, (_, i) => i));
    });

    it('normalizes Bayer data symmetrically in [0..1] range without bias', () => {
      const norm4 = getNormalizedBayerData(4);
      expect(norm4.length).toBe(16);
      for (let i = 0; i < norm4.length; i++) {
        expect(norm4[i]).toBeGreaterThan(0);
        expect(norm4[i]).toBeLessThan(1);
      }
      // Minimum element is (0 + 0.5) / 16 = 0.03125
      expect(Math.min(...norm4)).toBeCloseTo(0.5 / 16, 5);
      // Maximum element is (15 + 0.5) / 16 = 0.96875
      expect(Math.max(...norm4)).toBeCloseTo(15.5 / 16, 5);
    });

    it('retrieves periodic Bayer threshold correctly for arbitrary coordinates', () => {
      const t0 = getBayerThreshold(0, 0, 4);
      const t4 = getBayerThreshold(4, 4, 4);
      const t8 = getBayerThreshold(8, 8, 4);
      expect(t0).toBe(t4);
      expect(t0).toBe(t8);
      expect(t0).toBeCloseTo(0.5 / 16, 5);
    });
  });

  describe('Posterization Math', () => {
    it('quantizes to discrete levels accurately', () => {
      // 2 levels -> 0.0 or 1.0
      expect(posterizeLevel(0.0, 2)).toBe(0.0);
      expect(posterizeLevel(0.49, 2)).toBe(0.0);
      expect(posterizeLevel(0.51, 2)).toBe(1.0);
      expect(posterizeLevel(1.0, 2)).toBe(1.0);

      // 4 levels -> 0, 1/3, 2/3, 1
      expect(posterizeLevel(0.0, 4)).toBeCloseTo(0.0, 4);
      expect(posterizeLevel(0.33, 4)).toBeCloseTo(1 / 3, 4);
      expect(posterizeLevel(0.66, 4)).toBeCloseTo(2 / 3, 4);
      expect(posterizeLevel(1.0, 4)).toBeCloseTo(1.0, 4);
    });

    it('posterizes RGB vector per channel', () => {
      const res = posterizeRgb([0.1, 0.55, 0.9], 3); // 3 levels: 0, 0.5, 1.0
      expect(res[0]).toBe(0.0);
      expect(res[1]).toBe(0.5);
      expect(res[2]).toBe(1.0);
    });
  });

  describe('Ordered Dither Math', () => {
    it('produces 1-bit binary output [0, 1] for 1-bit depth', () => {
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          const v = orderedDitherValue(0.5, x, y, 4, 1);
          expect(v === 0 || v === 1).toBe(true);
        }
      }
    });

    it('reproduces 50% checkerboard / threshold pattern at value 0.5', () => {
      let ones = 0;
      let zeros = 0;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          const v = orderedDitherValue(0.5, x, y, 4, 1);
          if (v === 1) ones++;
          else zeros++;
        }
      }
      expect(ones).toBe(8);
      expect(zeros).toBe(8);
    });
  });

  describe('Heatmap Color Ramp Interpolation', () => {
    it('evaluates endpoints accurately', () => {
      const darkBlue = evaluateHeatmapRamp(0.0, DEFAULT_THERMAL_STOPS);
      expect(darkBlue).toEqual([0.0, 0.0, 0.5]);

      const white = evaluateHeatmapRamp(1.0, DEFAULT_THERMAL_STOPS);
      expect(white).toEqual([1.0, 1.0, 1.0]);
    });

    it('interpolates smoothly between stops', () => {
      // Between stop 0 (0.0: [0, 0, 0.5]) and stop 1 (0.2: [0, 0.5, 1.0])
      // At t = 0.1 (midpoint of span 0.2):
      // r = 0, g = 0.25, b = 0.75
      const mid = evaluateHeatmapRamp(0.1, DEFAULT_THERMAL_STOPS);
      expect(mid[0]).toBeCloseTo(0.0, 4);
      expect(mid[1]).toBeCloseTo(0.25, 4);
      expect(mid[2]).toBeCloseTo(0.75, 4);
    });
  });

  describe('Procedural 2D Hash', () => {
    it('produces deterministic pseudo-random float in [0..1)', () => {
      const h1 = hash2d(10, 20, 42);
      const h2 = hash2d(10, 20, 42);
      expect(h1).toBe(h2);
      expect(h1).toBeGreaterThanOrEqual(0);
      expect(h1).toBeLessThan(1);
    });

    it('produces well-distributed values across adjacent coordinates', () => {
      const hA = hash2d(10, 20, 1);
      const hB = hash2d(11, 20, 1);
      const hC = hash2d(10, 21, 1);
      expect(Math.abs(hA - hB)).toBeGreaterThan(0.01);
      expect(Math.abs(hA - hC)).toBeGreaterThan(0.01);
    });
  });
});
