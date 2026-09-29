import { describe, it, expect } from 'vitest';
import { tsRgbToHsl, tsHslToRgb, tsApplyHsl } from '../tone/hsl';

describe('Task 4: HSL RGB<->HSL Round-Trip & Adjustments', () => {
  it('pure TS reference round-trips RGB -> HSL -> RGB within <= 1/255 error across color space', () => {
    const testColors: [number, number, number][] = [
      [1.0, 0.0, 0.0],       // Red
      [0.0, 1.0, 0.0],       // Green
      [0.0, 0.0, 1.0],       // Blue
      [1.0, 1.0, 0.0],       // Yellow
      [0.0, 1.0, 1.0],       // Cyan
      [1.0, 0.0, 1.0],       // Magenta
      [1.0, 1.0, 1.0],       // White
      [0.0, 0.0, 0.0],       // Black
      [0.5, 0.5, 0.5],       // Neutral Gray
      [0.85, 0.42, 0.18],    // Orange
      [0.24, 0.65, 0.32],    // Forest Green
      [0.45, 0.12, 0.78],    // Purple
    ];

    const maxTolerance = 1.0 / 255.0 + 1e-4;

    for (const [r, g, b] of testColors) {
      const [h, s, l] = tsRgbToHsl(r, g, b);
      const [rOut, gOut, bOut] = tsHslToRgb(h, s, l);

      expect(Math.abs(rOut - r)).toBeLessThanOrEqual(maxTolerance);
      expect(Math.abs(gOut - g)).toBeLessThanOrEqual(maxTolerance);
      expect(Math.abs(bOut - b)).toBeLessThanOrEqual(maxTolerance);
    }
  });

  it('rotates hue by 120° mapping Red to Green', () => {
    const [r, g, b] = tsApplyHsl(1.0, 0.0, 0.0, 120, 0, 0);
    expect(r).toBeCloseTo(0.0, 4);
    expect(g).toBeCloseTo(1.0, 4);
    expect(b).toBeCloseTo(0.0, 4);
  });

  it('desaturates to grayscale when saturation is -100%', () => {
    const [r, g, b] = tsApplyHsl(0.8, 0.2, 0.4, 0, -100, 0);
    expect(r).toBeCloseTo(g, 4);
    expect(g).toBeCloseTo(b, 4);
  });

  it('boosts lightness correctly towards pure white', () => {
    const [r, g, b] = tsApplyHsl(0.5, 0.2, 0.2, 0, 0, 100);
    expect(r).toBeCloseTo(1.0, 4);
    expect(g).toBeCloseTo(1.0, 4);
    expect(b).toBeCloseTo(1.0, 4);
  });
});
