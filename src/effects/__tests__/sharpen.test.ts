import { describe, it, expect } from 'vitest';
import { tsUnsharpMask } from '../focus/sharpen';

describe('Task 6: Sharpen Unsharp Mask Threshold Behavior', () => {
  it('does NOT modify colors when the blur difference is below threshold', () => {
    const orig: [number, number, number] = [0.50, 0.50, 0.50];
    const blur: [number, number, number] = [0.505, 0.505, 0.505]; // diff ~0.005 < threshold 0.02

    const result = tsUnsharpMask(orig, blur, 2.0, 0.02);
    expect(result[0]).toBe(0.50);
    expect(result[1]).toBe(0.50);
    expect(result[2]).toBe(0.50);
  });

  it('amplifies edge differences scaled by amount when above threshold', () => {
    const orig: [number, number, number] = [0.70, 0.70, 0.70];
    const blur: [number, number, number] = [0.50, 0.50, 0.50]; // diff = 0.20 > threshold 0.02

    // amount = 1.5 -> diff * 1.5 = 0.30 -> res = 0.70 + 0.30 = 1.0
    const result = tsUnsharpMask(orig, blur, 1.5, 0.02);
    expect(result[0]).toBeCloseTo(1.0, 4);
    expect(result[1]).toBeCloseTo(1.0, 4);
    expect(result[2]).toBeCloseTo(1.0, 4);
  });

  it('clamps output to [0, 1] range to avoid floating-point overflow', () => {
    const orig: [number, number, number] = [0.90, 0.90, 0.90];
    const blur: [number, number, number] = [0.50, 0.50, 0.50]; // diff = 0.40

    // With huge amount = 5.0, diff * 5 = 2.0, total = 2.9 -> clamped to 1.0
    const result = tsUnsharpMask(orig, blur, 5.0, 0.01);
    expect(result[0]).toBe(1.0);
    expect(result[1]).toBe(1.0);
    expect(result[2]).toBe(1.0);
  });
});
