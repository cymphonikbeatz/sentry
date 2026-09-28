import { describe, it, expect } from 'vitest';
import {
  calculateAspectFit,
  imageToScreenCoords,
  screenToImageCoords,
} from '../coordinates';

describe('Coordinate Mapping Engine (calculateAspectFit)', () => {
  it('correctly calculates pillarbox when container is wider than image (16:9 in 2:1)', () => {
    // 1600x900 image in 2000x1000 container
    const bounds = {
      containerWidth: 2000,
      containerHeight: 1000,
      imageWidth: 1600,
      imageHeight: 900,
    };
    const fit = calculateAspectFit(bounds);

    expect(fit.height).toBe(1000);
    expect(fit.width).toBeCloseTo(1000 * (16 / 9), 5);
    expect(fit.y).toBe(0);
    expect(fit.x).toBeCloseTo((2000 - fit.width) / 2, 5);
  });

  it('correctly calculates letterbox when container is taller than image (16:9 in 1:1)', () => {
    // 1600x900 image in 1000x1000 container
    const bounds = {
      containerWidth: 1000,
      containerHeight: 1000,
      imageWidth: 1600,
      imageHeight: 900,
    };
    const fit = calculateAspectFit(bounds);

    expect(fit.width).toBe(1000);
    expect(fit.height).toBeCloseTo(1000 * (9 / 16), 5);
    expect(fit.x).toBe(0);
    expect(fit.y).toBeCloseTo((1000 - fit.height) / 2, 5);
  });

  it('handles exact aspect matches with zero offset', () => {
    const bounds = {
      containerWidth: 1920,
      containerHeight: 1080,
      imageWidth: 3840,
      imageHeight: 2160,
    };
    const fit = calculateAspectFit(bounds);

    expect(fit.x).toBe(0);
    expect(fit.y).toBe(0);
    expect(fit.width).toBe(1920);
    expect(fit.height).toBe(1080);
    expect(fit.scale).toBe(0.5);
  });

  it('handles zero or degenerate dimensions gracefully', () => {
    const fit = calculateAspectFit({
      containerWidth: 0,
      containerHeight: 0,
      imageWidth: 100,
      imageHeight: 100,
    });
    expect(fit.width).toBe(0);
    expect(fit.height).toBe(0);
  });
});

describe('imageToScreenCoords & screenToImageCoords round-trip', () => {
  const bounds = {
    containerWidth: 1200,
    containerHeight: 800,
    imageWidth: 1920,
    imageHeight: 1080,
  };

  it('maps center (0.5, 0.5) to container center', () => {
    const screen = imageToScreenCoords({ u: 0.5, v: 0.5 }, bounds);
    expect(screen.x).toBeCloseTo(bounds.containerWidth / 2, 3);
    expect(screen.y).toBeCloseTo(bounds.containerHeight / 2, 3);
  });

  it('round-trips arbitrarily chosen coordinates with high precision', () => {
    const testPoints = [
      { u: 0.0, v: 0.0 },
      { u: 1.0, v: 1.0 },
      { u: 0.25, v: 0.75 },
      { u: 0.82, v: 0.19 },
    ];

    for (const pt of testPoints) {
      const screen = imageToScreenCoords(pt, bounds);
      const back = screenToImageCoords(screen, bounds);
      expect(back.u).toBeCloseTo(pt.u, 5);
      expect(back.v).toBeCloseTo(pt.v, 5);
    }
  });

  it('clamps out-of-bounds screen coordinates when clamp=true', () => {
    const out = screenToImageCoords({ x: -500, y: 5000 }, bounds, true);
    expect(out.u).toBe(0.0);
    expect(out.v).toBe(1.0);
  });
});
