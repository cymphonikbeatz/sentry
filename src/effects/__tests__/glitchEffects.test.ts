import { describe, it, expect, beforeEach } from 'vitest';
import { getEffect, getEffectsByCategory } from '../registry';
import { layerStore } from '../../layers/store';
import { RgbSplitParams, ScanlinesParams, VhsParams, BlockGlitchParams } from '../../layers/types';

describe('Phase 7: GLITCH Category Effects & Registry Suite', () => {
  const GLITCH_EFFECT_IDS = [
    'rgb_split',
    'scanlines',
    'vhs',
    'block_glitch',
  ] as const;

  beforeEach(() => {
    layerStore.reset();
  });

  it('registers all 4 GLITCH effects in the effect registry', () => {
    for (const id of GLITCH_EFFECT_IDS) {
      const effect = getEffect(id);
      expect(effect, `Effect "${id}" should be registered`).toBeDefined();
      expect(effect?.category).toBe('GLITCH');
      expect(effect?.id).toBe(id);
      expect(effect?.label).toBeDefined();
      expect(effect?.description).toBeDefined();
      expect(effect?.defaultParams).toBeDefined();
      expect(effect?.paramSchema).toBeInstanceOf(Array);
      expect(effect?.paramSchema.length).toBeGreaterThan(0);
    }
  });

  it('retrieves exactly 4 effects when querying category GLITCH', () => {
    const glitchEffects = getEffectsByCategory('GLITCH');
    expect(glitchEffects.length).toBe(4);
    const ids = glitchEffects.map((e) => e.id);
    for (const id of GLITCH_EFFECT_IDS) {
      expect(ids).toContain(id);
    }
  });

  it('verifies default parameter structures and types for all GLITCH effects', () => {
    const rgbSplit = getEffect('rgb_split')!;
    const rgbParams = rgbSplit.defaultParams as RgbSplitParams;
    expect(rgbParams.kind).toBe('rgb_split');
    expect(rgbParams.amount).toBe(0.02);
    expect(rgbParams.angle).toBe(0);
    expect(rgbParams.mode).toBe('directional');
    expect(rgbParams.lumaProtection).toBe(0.0);

    const scanlines = getEffect('scanlines')!;
    const scanParams = scanlines.defaultParams as ScanlinesParams;
    expect(scanParams.kind).toBe('scanlines');
    expect(scanParams.count).toBe(300);
    expect(scanParams.intensity).toBe(0.4);
    expect(scanParams.beamSharpness).toBe(1.2);
    expect(scanParams.curvature).toBe(0.04);
    expect(scanParams.vignette).toBe(0.25);

    const vhs = getEffect('vhs')!;
    const vhsParams = vhs.defaultParams as VhsParams;
    expect(vhsParams.kind).toBe('vhs');
    expect(vhsParams.jitter).toBe(0.35);
    expect(vhsParams.colorBleed).toBe(0.5);
    expect(vhsParams.tapeNoise).toBe(0.3);
    expect(vhsParams.headSwitching).toBe(0.4);
    expect(vhsParams.seed).toBeDefined();

    const blockGlitch = getEffect('block_glitch')!;
    const blockParams = blockGlitch.defaultParams as BlockGlitchParams;
    expect(blockParams.kind).toBe('block_glitch');
    expect(blockParams.blockSize).toBe(0.05);
    expect(blockParams.corruption).toBe(0.35);
    expect(blockParams.displacement).toBe(0.08);
    expect(blockParams.colorDrift).toBe(0.4);
    expect(blockParams.seed).toBeDefined();
  });

  it('verifies parameter schema properties and conditional visibility', () => {
    const rgbSplit = getEffect('rgb_split')!;
    const angleSchema = rgbSplit.paramSchema.find((p) => p.key === 'angle');
    expect(angleSchema).toBeDefined();
    expect(angleSchema?.visibleIf).toBeDefined();
    // Angle visible in directional mode, hidden in radial mode
    expect(angleSchema?.visibleIf?.({ mode: 'directional' })).toBe(true);
    expect(angleSchema?.visibleIf?.({ mode: 'radial' })).toBe(false);

    const amountSchema = rgbSplit.paramSchema.find((p) => p.key === 'amount');
    expect(amountSchema).toBeDefined();
    if (amountSchema?.type === 'slider') {
      expect(amountSchema.isSpatial).toBe(true);
    }

    const blockGlitch = getEffect('block_glitch')!;
    const blockSizeSchema = blockGlitch.paramSchema.find((p) => p.key === 'blockSize');
    expect(blockSizeSchema).toBeDefined();
    if (blockSizeSchema?.type === 'slider') {
      expect(blockSizeSchema.isSpatial).toBe(true);
    }
  });

  it('supports adding every GLITCH effect layer via layerStore.addEffectLayer', () => {
    for (const id of GLITCH_EFFECT_IDS) {
      const layer = layerStore.addEffectLayer(id);
      expect(layer).toBeDefined();
      if (!layer) continue;
      expect(layer.type).toBe('effect');
      expect(layer.params.kind).toBe(id);

      const retrieved = layerStore.getState().layers.find((l) => l.id === layer.id);
      expect(retrieved).toBeDefined();
      expect(retrieved?.params.kind).toBe(id);
    }

    const state = layerStore.getState();
    // 1 base background layer + 4 effect layers = 5 layers
    expect(state.layers.length).toBe(5);
  });

  it('supports updating parameters for GLITCH effect layers', () => {
    const layer = layerStore.addEffectLayer('rgb_split');
    expect(layer).toBeDefined();
    if (!layer) return;

    layerStore.updateParams(layer.id, {
      ...layer.params,
      amount: 0.05,
      mode: 'radial',
      lumaProtection: 0.5,
    });

    const updated = layerStore.getState().layers.find((l) => l.id === layer.id);
    expect(updated).toBeDefined();
    const params = updated?.params as RgbSplitParams;
    expect(params.amount).toBe(0.05);
    expect(params.mode).toBe('radial');
    expect(params.lumaProtection).toBe(0.5);
  });

  it('supports undo and redo for GLITCH effect mutations', () => {
    const layer = layerStore.addEffectLayer('scanlines');
    expect(layer).toBeDefined();
    if (!layer) return;

    expect(layerStore.getState().layers.length).toBe(2);

    layerStore.undo();
    expect(layerStore.getState().layers.length).toBe(1);

    layerStore.redo();
    expect(layerStore.getState().layers.length).toBe(2);
    expect(layerStore.getState().layers[1].params.kind).toBe('scanlines');
  });
});
