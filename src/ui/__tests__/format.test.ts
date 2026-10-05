import { describe, it, expect } from 'vitest';
import { formatSliderDisplayValue } from '../format';
import { effectRegistry } from '../../effects/registry';
import { shortcutManager } from '../shortcutManager';

describe('formatSliderDisplayValue schema-to-display formatting audit', () => {
  it('formats exposure EV with sign and EV unit', () => {
    const expSchema = effectRegistry.exposure.paramSchema[0];
    if (expSchema.type !== 'slider') throw new Error('Expected slider');

    expect(formatSliderDisplayValue(expSchema, 0.0)).toBe('+0.00 EV');
    expect(formatSliderDisplayValue(expSchema, 1.25)).toBe('+1.25 EV');
    expect(formatSliderDisplayValue(expSchema, -0.75)).toBe('-0.75 EV');
  });

  it('formats normalized 0..1 effects as clean integer percentages', () => {
    // Grain amount & luminance response
    const grainAmount = effectRegistry.grain.paramSchema.find((p) => p.key === 'amount')!;
    if (grainAmount.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(grainAmount, 0.45)).toBe('45%');

    const grainLum = effectRegistry.grain.paramSchema.find((p) => p.key === 'luminanceResponse')!;
    if (grainLum.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(grainLum, 0.5)).toBe('50%');

    // Split tone shadowStrength & fade
    const stFade = effectRegistry.split_tone.paramSchema.find((p) => p.key === 'fade')!;
    if (stFade.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(stFade, 0.18)).toBe('18%');

    // Bloom threshold & softKnee
    const bloomThresh = effectRegistry.bloom.paramSchema.find((p) => p.key === 'threshold')!;
    if (bloomThresh.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(bloomThresh, 0.62)).toBe('62%');

    // Soft focus mix
    const sfMix = effectRegistry.soft_focus.paramSchema.find((p) => p.key === 'mix')!;
    if (sfMix.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(sfMix, 0.25)).toBe('25%');

    // Vignette feather
    const vigFeather = effectRegistry.vignette.paramSchema.find((p) => p.key === 'feather')!;
    if (vigFeather.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(vigFeather, 0.47)).toBe('47%');
  });

  it('formats spatial parameters as readable percentage of image dimensions', () => {
    // Bloom spread: 0.033 -> 3.3%
    const bloomSpread = effectRegistry.bloom.paramSchema.find((p) => p.key === 'spread')!;
    if (bloomSpread.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(bloomSpread, 0.033)).toBe('3.3%');

    // Soft focus radius: 0.028 -> 2.8%
    const sfRadius = effectRegistry.soft_focus.paramSchema.find((p) => p.key === 'radius')!;
    if (sfRadius.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(sfRadius, 0.028)).toBe('2.8%');

    // Fringing amount: 0.0022 -> 0.22%
    const fringingAmount = effectRegistry.fringing.paramSchema.find((p) => p.key === 'amount')!;
    if (fringingAmount.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(fringingAmount, 0.0022)).toBe('0.22%');

    // Light streak width & softness
    const streakWidth = effectRegistry.light_streak.paramSchema.find((p) => p.key === 'width')!;
    if (streakWidth.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(streakWidth, 0.022)).toBe('2.2%');
  });

  it('formats intensity and strength multipliers as accurate percentages', () => {
    // Bloom strength: 0.55 -> 55%, 1.5 -> 150%
    const bloomStr = effectRegistry.bloom.paramSchema.find((p) => p.key === 'strength')!;
    if (bloomStr.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(bloomStr, 0.55)).toBe('55%');
    expect(formatSliderDisplayValue(bloomStr, 1.5)).toBe('150%');

    // Light streak intensity: 0.7 -> 70%
    const streakInt = effectRegistry.light_streak.paramSchema.find((p) => p.key === 'intensity')!;
    if (streakInt.type !== 'slider') throw new Error('Expected slider');
    expect(formatSliderDisplayValue(streakInt, 0.7)).toBe('70%');
  });
});
