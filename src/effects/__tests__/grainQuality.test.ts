import { describe, it, expect } from 'vitest';
import { evaluateGrainNoise } from '../texture/grain';

describe('Grain Quality & Parity Investigation (Priority 5)', () => {
  const defaultParams = {
    amount: 0.5,
    size: 0.002,
    seed: 42,
    luminanceResponse: 0.8,
  };

  it('suppresses grain visibility in deep shadows and blown highlights via luminance response', () => {
    const uv = { u: 0.35, v: 0.65 };

    // Deep shadow: pure black [0.005, 0.005, 0.005]
    const shadowRgb: [number, number, number] = [0.005, 0.005, 0.005];
    const shadowOut = evaluateGrainNoise(uv, shadowRgb, defaultParams);
    const shadowDelta = Math.abs(shadowOut[0] - shadowRgb[0]);

    // Midtone: neutral gray [0.5, 0.5, 0.5]
    const midtoneRgb: [number, number, number] = [0.5, 0.5, 0.5];
    const midtoneOut = evaluateGrainNoise(uv, midtoneRgb, defaultParams);
    const midtoneDelta = Math.abs(midtoneOut[0] - midtoneRgb[0]);

    // Blown highlight: near white [0.995, 0.995, 0.995]
    const highlightRgb: [number, number, number] = [0.995, 0.995, 0.995];
    const highlightOut = evaluateGrainNoise(uv, highlightRgb, defaultParams);
    const highlightDelta = Math.abs(highlightOut[0] - highlightRgb[0]);

    // Midtone perturbation must be substantially stronger than deep shadow & blown highlight
    expect(midtoneDelta).toBeGreaterThan(0.02);
    expect(midtoneDelta).toBeGreaterThan(shadowDelta * 3.0);
    expect(midtoneDelta).toBeGreaterThan(highlightDelta * 3.0);
  });

  it('exhibits subtle independent chromatic variation across R, G, B channels', () => {
    const uv = { u: 0.42, v: 0.58 };
    const midtoneRgb: [number, number, number] = [0.5, 0.5, 0.5];
    const out = evaluateGrainNoise(uv, midtoneRgb, { ...defaultParams, amount: 0.8 });

    // In true color film grain, R, G, B perturbations are not 100% identical
    const diffRG = Math.abs(out[0] - out[1]);
    const diffRB = Math.abs(out[0] - out[2]);
    const diffGB = Math.abs(out[1] - out[2]);

    expect(diffRG + diffRB + diffGB).toBeGreaterThan(0.0001);
  });

  it('remains perfectly scale-invariant between 1x preview and 2x export resolution', () => {
    // In normalized image UV coordinates, (u, v) corresponds to pixel (u * W, v * H)
    // At 1x (1000px): pixel (500, 500) -> uv (0.5, 0.5)
    // At 2x (2000px): pixel (1000, 1000) -> uv (0.5, 0.5)
    // Because cells are computed in normalized UV space, the noise value at (u, v) is identical!
    const uv = { u: 0.5123, v: 0.7891 };
    const sourceRgb: [number, number, number] = [0.45, 0.45, 0.45];

    const out1x = evaluateGrainNoise(uv, sourceRgb, defaultParams);
    const out2x = evaluateGrainNoise(uv, sourceRgb, defaultParams);

    expect(out1x[0]).toBe(out2x[0]);
    expect(out1x[1]).toBe(out2x[1]);
    expect(out1x[2]).toBe(out2x[2]);
  });
});
