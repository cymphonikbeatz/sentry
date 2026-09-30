import { describe, it, expect, beforeEach } from 'vitest';
import { getEffect, getEffectsByCategory } from '../registry';
import { layerStore } from '../../layers/store';

describe('Phase 6: PIXEL Category Effects & Registry Suite', () => {
  const PIXEL_EFFECT_IDS = [
    'dithering',
    'halftone',
    'dots',
    'pixelate',
    'threshold',
    'stippling',
    'heatmap',
    'risograph',
    'pointillism',
  ] as const;

  beforeEach(() => {
    layerStore.reset();
  });

  it('registers all 9 PIXEL effects in the effect registry', () => {
    for (const id of PIXEL_EFFECT_IDS) {
      const effect = getEffect(id);
      expect(effect, `Effect "${id}" should be registered`).toBeDefined();
      expect(effect?.category).toBe('PIXEL');
      expect(effect?.id).toBe(id);
      expect(effect?.label).toBeDefined();
      expect(effect?.description).toBeDefined();
      expect(effect?.defaultParams).toBeDefined();
      expect(effect?.paramSchema).toBeInstanceOf(Array);
    }
  });

  it('retrieves exactly 9 effects when querying category PIXEL', () => {
    const pixelEffects = getEffectsByCategory('PIXEL');
    expect(pixelEffects.length).toBe(9);
    const ids = pixelEffects.map((e) => e.id);
    for (const id of PIXEL_EFFECT_IDS) {
      expect(ids).toContain(id);
    }
  });

  it('supports adding every PIXEL effect layer via layerStore.addEffectLayer', () => {
    for (const id of PIXEL_EFFECT_IDS) {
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
    // 1 base background layer + 9 effect layers = 10 layers
    expect(state.layers.length).toBe(10);
  });

  it('has valid paramSchema with matching default parameters for all 9 effects', () => {
    for (const id of PIXEL_EFFECT_IDS) {
      const effect = getEffect(id)!;
      for (const item of effect.paramSchema) {
        expect(item.key).toBeDefined();
        expect(item.label).toBeDefined();
        expect(item.type).toBeDefined();

        const defaultVal = (effect.defaultParams as any)[item.key];
        expect(defaultVal, `Default param for ${item.key} in ${id} should exist`).toBeDefined();

        if (item.type === 'slider') {
          expect(typeof item.min).toBe('number');
          expect(typeof item.max).toBe('number');
          expect(item.min).toBeLessThan(item.max);
          expect(defaultVal).toBeGreaterThanOrEqual(item.min);
          expect(defaultVal).toBeLessThanOrEqual(item.max);
        } else if (item.type === 'toggle') {
          expect(typeof defaultVal).toBe('boolean');
        } else if (item.type === 'select') {
          expect(item.options.length).toBeGreaterThan(0);
          const validValues = item.options.map((o) => o.value);
          expect(validValues).toContain(defaultVal);
        } else if (item.type === 'color') {
          expect(typeof defaultVal).toBe('string');
          expect(defaultVal.startsWith('#')).toBe(true);
        }
      }
    }
  });

  it('supports updating parameters on a pixel effect layer', () => {
    const layer = layerStore.addEffectLayer('dithering');
    expect(layer).toBeDefined();
    if (!layer) return;
    layerStore.updateParams(layer.id, {
      kind: 'dithering',
      matrixSize: '8x8',
      bitDepth: 4,
      pixelSize: 2,
      preserveColors: true,
      color: '#ffffff',
      backgroundColor: '#000000',
    });

    const updated = layerStore.getState().layers.find((l) => l.id === layer.id);
    const params = updated?.params as any;
    expect(params.matrixSize).toBe('8x8');
    expect(params.bitDepth).toBe(4);
    expect(params.pixelSize).toBe(2);
    expect(params.preserveColors).toBe(true);
  });
});
