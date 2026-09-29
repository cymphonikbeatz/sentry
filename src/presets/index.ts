/**
 * Sentry Stack Presets (Phase 3)
 *
 * Direct port of the five built-in presets from reference/halation-prototype.html.
 * Applying any preset replaces all non-background layers in ONE undo step.
 */

import { StackPreset } from './types';
import {
  SplitToneParams,
  BloomParams,
  SoftFocusParams,
  FringingParams,
  VignetteParams,
  GrainParams,
} from '../layers/types';

export * from './types';
export * from './userPresets';

export const PORTRAIT_GLOW: StackPreset = {
  id: 'portrait_glow',
  name: 'Portrait glow',
  description: 'Warm highlight bloom with lifted dusk shadows and fine portrait grain',
  layers: [
    {
      type: 'effect',
      effectId: 'split_tone',
      name: 'Split Tone',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'split_tone',
        shadowColor: '#122a44',
        highlightColor: '#ff6a2e',
        shadowStrength: 0.52,
        highlightStrength: 0.58,
        fade: 0.14,
      } as SplitToneParams,
    },
    {
      type: 'effect',
      effectId: 'soft_focus',
      name: 'Soft Focus',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'soft_focus',
        radius: 32 / 900,
        mix: 0.32,
      } as SoftFocusParams,
    },
    {
      type: 'effect',
      effectId: 'bloom',
      name: 'Bloom',
      visible: true,
      opacity: 1.0,
      blendMode: 'Screen',
      params: {
        kind: 'bloom',
        threshold: 0.58,
        softKnee: 0.5,
        strength: 0.65,
        spread: 36 / 900,
      } as BloomParams,
    },
    {
      type: 'effect',
      effectId: 'fringing',
      name: 'Fringing',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'fringing',
        amount: 4 / 900,
        mode: 'radial',
      } as FringingParams,
    },
    {
      type: 'effect',
      effectId: 'vignette',
      name: 'Vignette',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'vignette',
        strength: 0.44,
        size: 0.72,
        feather: 0.47,
      } as VignetteParams,
    },
    {
      type: 'effect',
      effectId: 'grain',
      name: 'Grain',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'grain',
        amount: 0.5,
        size: 2 / 1000,
        seed: 101,
        luminanceResponse: 0.5,
      } as GrainParams,
    },
  ],
};

export const WARM_MUG: StackPreset = {
  id: 'warm_mug',
  name: 'Warm mug',
  description: 'Deep warm amber tones with creamy soft focus and lifted blacks',
  layers: [
    {
      type: 'effect',
      effectId: 'split_tone',
      name: 'Split Tone',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'split_tone',
        shadowColor: '#1c3a5e',
        highlightColor: '#ff8a3d',
        shadowStrength: 0.38,
        highlightStrength: 0.6,
        fade: 0.22,
      } as SplitToneParams,
    },
    {
      type: 'effect',
      effectId: 'soft_focus',
      name: 'Soft Focus',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'soft_focus',
        radius: 45 / 900,
        mix: 0.45,
      } as SoftFocusParams,
    },
    {
      type: 'effect',
      effectId: 'bloom',
      name: 'Bloom',
      visible: true,
      opacity: 1.0,
      blendMode: 'Screen',
      params: {
        kind: 'bloom',
        threshold: 0.55,
        softKnee: 0.5,
        strength: 0.6,
        spread: 40 / 900,
      } as BloomParams,
    },
    {
      type: 'effect',
      effectId: 'fringing',
      name: 'Fringing',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'fringing',
        amount: 2 / 900,
        mode: 'radial',
      } as FringingParams,
    },
    {
      type: 'effect',
      effectId: 'vignette',
      name: 'Vignette',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'vignette',
        strength: 0.3,
        size: 0.72,
        feather: 0.47,
      } as VignetteParams,
    },
    {
      type: 'effect',
      effectId: 'grain',
      name: 'Grain',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'grain',
        amount: 0.55,
        size: 2 / 1000,
        seed: 102,
        luminanceResponse: 0.5,
      } as GrainParams,
    },
  ],
};

export const DUSK_COMPANION: StackPreset = {
  id: 'dusk_companion',
  name: 'Dusk companion',
  description: 'Subtle twilight glow with balanced contrast and gentle chromatic edging',
  layers: [
    {
      type: 'effect',
      effectId: 'split_tone',
      name: 'Split Tone',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'split_tone',
        shadowColor: '#173252',
        highlightColor: '#ff7a3d',
        shadowStrength: 0.45,
        highlightStrength: 0.52,
        fade: 0.16,
      } as SplitToneParams,
    },
    {
      type: 'effect',
      effectId: 'soft_focus',
      name: 'Soft Focus',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'soft_focus',
        radius: 28 / 900,
        mix: 0.28,
      } as SoftFocusParams,
    },
    {
      type: 'effect',
      effectId: 'bloom',
      name: 'Bloom',
      visible: true,
      opacity: 1.0,
      blendMode: 'Screen',
      params: {
        kind: 'bloom',
        threshold: 0.6,
        softKnee: 0.5,
        strength: 0.5,
        spread: 28 / 900,
      } as BloomParams,
    },
    {
      type: 'effect',
      effectId: 'fringing',
      name: 'Fringing',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'fringing',
        amount: 3 / 900,
        mode: 'radial',
      } as FringingParams,
    },
    {
      type: 'effect',
      effectId: 'vignette',
      name: 'Vignette',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'vignette',
        strength: 0.35,
        size: 0.72,
        feather: 0.47,
      } as VignetteParams,
    },
    {
      type: 'effect',
      effectId: 'grain',
      name: 'Grain',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'grain',
        amount: 0.48,
        size: 2 / 1000,
        seed: 103,
        luminanceResponse: 0.5,
      } as GrainParams,
    },
  ],
};

export const GAS_STATION: StackPreset = {
  id: 'gas_station',
  name: 'Gas station',
  description: 'Cool nighttime sodium vapor look with horizontal streak-style fringing',
  layers: [
    {
      type: 'effect',
      effectId: 'split_tone',
      name: 'Split Tone',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'split_tone',
        shadowColor: '#123a5e',
        highlightColor: '#ffb238',
        shadowStrength: 0.4,
        highlightStrength: 0.55,
        fade: 0.1,
      } as SplitToneParams,
    },
    {
      type: 'effect',
      effectId: 'soft_focus',
      name: 'Soft Focus',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'soft_focus',
        radius: 15 / 900,
        mix: 0.15,
      } as SoftFocusParams,
    },
    {
      type: 'effect',
      effectId: 'bloom',
      name: 'Bloom',
      visible: true,
      opacity: 1.0,
      blendMode: 'Screen',
      params: {
        kind: 'bloom',
        threshold: 0.7,
        softKnee: 0.5,
        strength: 0.45,
        spread: 22 / 900,
      } as BloomParams,
    },
    {
      type: 'effect',
      effectId: 'fringing',
      name: 'Fringing',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'fringing',
        amount: 2 / 900,
        mode: 'horizontal',
      } as FringingParams,
    },
    {
      type: 'effect',
      effectId: 'vignette',
      name: 'Vignette',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'vignette',
        strength: 0.2,
        size: 0.72,
        feather: 0.47,
      } as VignetteParams,
    },
    {
      type: 'effect',
      effectId: 'grain',
      name: 'Grain',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'grain',
        amount: 0.6,
        size: 1 / 1000,
        seed: 104,
        luminanceResponse: 0.5,
      } as GrainParams,
    },
  ],
};

export const PORCH_LIGHT: StackPreset = {
  id: 'porch_light',
  name: 'Porch light',
  description: 'Heavy atmospheric glow with rich saturated shadows and pronounced vignette',
  layers: [
    {
      type: 'effect',
      effectId: 'split_tone',
      name: 'Split Tone',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'split_tone',
        shadowColor: '#1a2340',
        highlightColor: '#ff7a3d',
        shadowStrength: 0.55,
        highlightStrength: 0.5,
        fade: 0.12,
      } as SplitToneParams,
    },
    {
      type: 'effect',
      effectId: 'soft_focus',
      name: 'Soft Focus',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'soft_focus',
        radius: 38 / 900,
        mix: 0.38,
      } as SoftFocusParams,
    },
    {
      type: 'effect',
      effectId: 'bloom',
      name: 'Bloom',
      visible: true,
      opacity: 1.0,
      blendMode: 'Screen',
      params: {
        kind: 'bloom',
        threshold: 0.52,
        softKnee: 0.5,
        strength: 0.7,
        spread: 45 / 900,
      } as BloomParams,
    },
    {
      type: 'effect',
      effectId: 'fringing',
      name: 'Fringing',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'fringing',
        amount: 3 / 900,
        mode: 'radial',
      } as FringingParams,
    },
    {
      type: 'effect',
      effectId: 'vignette',
      name: 'Vignette',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'vignette',
        strength: 0.5,
        size: 0.72,
        feather: 0.47,
      } as VignetteParams,
    },
    {
      type: 'effect',
      effectId: 'grain',
      name: 'Grain',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: {
        kind: 'grain',
        amount: 0.52,
        size: 2 / 1000,
        seed: 105,
        luminanceResponse: 0.5,
      } as GrainParams,
    },
  ],
};

export const HALATION_PRESETS: readonly StackPreset[] = [
  PORTRAIT_GLOW,
  WARM_MUG,
  DUSK_COMPANION,
  GAS_STATION,
  PORCH_LIGHT,
];

export function getPresetById(id: string): StackPreset | undefined {
  return HALATION_PRESETS.find((p) => p.id === id);
}
