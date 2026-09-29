import { describe, it, expect } from 'vitest';
import { LayerStore } from '../../layers/store';
import { HALATION_PRESETS, PORTRAIT_GLOW, WARM_MUG } from '../index';
import { createInitialStack } from '../../layers/types';

describe('Halation Stack Presets', () => {
  it('defines all 5 prototype presets with complete effect layers', () => {
    expect(HALATION_PRESETS.length).toBe(5);
    const ids = HALATION_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'portrait_glow',
      'warm_mug',
      'dusk_companion',
      'gas_station',
      'porch_light',
    ]);

    for (const preset of HALATION_PRESETS) {
      expect(preset.layers.length).toBe(6);
      const effectIds = preset.layers.map((l) => l.effectId);
      expect(effectIds).toEqual([
        'split_tone',
        'soft_focus',
        'bloom',
        'fringing',
        'vignette',
        'grain',
      ]);
    }
  });

  it('applying a preset replaces all non-background layers in ONE history step', () => {
    const store = new LayerStore(createInitialStack());
    expect(store.getState().layers.length).toBe(1); // Background only
    expect(store.canUndo).toBe(false);

    // Apply Portrait Glow
    store.applyPreset(PORTRAIT_GLOW);
    const stateAfterPreset = store.getState();
    expect(stateAfterPreset.layers.length).toBe(7); // Background + 6 effects
    expect(stateAfterPreset.layers[0].type).toBe('image');
    expect(stateAfterPreset.layers[0].name).toBe('Background');
    expect(store.canUndo).toBe(true);

    // Undo takes us directly back to initial single-layer stack in exactly one step
    store.undo();
    expect(store.getState().layers.length).toBe(1);
    expect(store.canUndo).toBe(false);
    expect(store.canRedo).toBe(true);

    // Redo restores all 7 layers in one step
    store.redo();
    expect(store.getState().layers.length).toBe(7);

    // Applying another preset also takes one step
    store.applyPreset(WARM_MUG);
    expect(store.getState().layers.length).toBe(7);
    store.undo();
    expect(store.getState().layers[1].params).toEqual(PORTRAIT_GLOW.layers[0].params);
  });
});
