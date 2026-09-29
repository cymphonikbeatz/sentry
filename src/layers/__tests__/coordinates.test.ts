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
    // x = -500 clamps to left edge (u=0.0)
    // y = 5000 (below bottom of screen) clamps to bottom edge in UV space (v=0.0)
    const outBottom = screenToImageCoords({ x: -500, y: 5000 }, bounds, true);
    expect(outBottom.u).toBe(0.0);
    expect(outBottom.v).toBe(0.0);

    // y = -500 (above top of screen) clamps to top edge in UV space (v=1.0)
    const outTop = screenToImageCoords({ x: 2500, y: -500 }, bounds, true);
    expect(outTop.u).toBe(1.0);
    expect(outTop.v).toBe(1.0);
  });
});

describe('Light Streak Screen-to-Shader Drag Test (No Vertical Mirroring)', () => {
  it('drags handle to known screen position and asserts streak renders at corresponding image position, not its vertical mirror', async () => {
    const { evaluateLightStreak } = await import('../../effects/light/lightStreak');

    const bounds = {
      containerWidth: 1000,
      containerHeight: 1000,
      imageWidth: 1000,
      imageHeight: 1000,
    };

    // User drags handle p1 to screen position at the upper quarter: x=200px, y=200px (20% from top)
    // and p2 to x=800px, y=200px (20% from top, horizontal line across the upper photo)
    const p1Screen = { x: 200, y: 200 };
    const p2Screen = { x: 800, y: 200 };

    const p1 = screenToImageCoords(p1Screen, bounds);
    const p2 = screenToImageCoords(p2Screen, bounds);

    // In normalized UV space, upper photo (20% from top) must have v = 0.8
    expect(p1.u).toBeCloseTo(0.2, 5);
    expect(p1.v).toBeCloseTo(0.8, 5);
    expect(p2.u).toBeCloseTo(0.8, 5);
    expect(p2.v).toBeCloseTo(0.8, 5);

    // Image-to-screen round trip must place SVG handle circles exactly at screen y = 200
    const p1Back = imageToScreenCoords(p1, bounds);
    const p2Back = imageToScreenCoords(p2, bounds);
    expect(p1Back.x).toBeCloseTo(200, 3);
    expect(p1Back.y).toBeCloseTo(200, 3);
    expect(p2Back.x).toBeCloseTo(800, 3);
    expect(p2Back.y).toBeCloseTo(200, 3);

    // Evaluate streak shader at:
    // (A) The target position in the upper photo: UV = (0.5, 0.8) [screen y = 200]
    // (B) The vertical mirror position in the lower photo: UV = (0.5, 0.2) [screen y = 800]
    const params = { width: 0.02, softness: 0.03, intensity: 1.0 };
    const intensityAtTarget = evaluateLightStreak({ u: 0.5, v: 0.8 }, p1, p2, params, 1.0);
    const intensityAtMirror = evaluateLightStreak({ u: 0.5, v: 0.2 }, p1, p2, params, 1.0);

    // Streak must be strongly present at the target position, and zero at its vertical mirror
    expect(intensityAtTarget).toBeGreaterThan(0.9);
    expect(intensityAtMirror).toBeCloseTo(0.0, 5);
  });
});
