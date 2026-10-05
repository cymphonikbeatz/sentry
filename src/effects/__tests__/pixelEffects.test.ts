import { describe, it, expect, beforeEach } from 'vitest';
import { getEffect, getEffectsByCategory } from '../registry';
import { layerStore } from '../../layers/store';
import { orderedDitherValue } from '../pixel/math';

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

  it('verifies halftone screen pattern options (dot, line, cross)', () => {
    const effect = getEffect('halftone')!;
    expect(effect).toBeDefined();
    const shapeParam = effect.paramSchema.find((p) => p.key === 'shape');
    expect(shapeParam).toBeDefined();
    expect(shapeParam?.type).toBe('select');
    if (shapeParam?.type === 'select') {
      const values = shapeParam.options.map((o) => o.value);
      expect(values).toContain('dot');
      expect(values).toContain('line');
      expect(values).toContain('cross');
    }

    const layer = layerStore.addEffectLayer('halftone')!;
    expect(layer).toBeDefined();
    layerStore.updateParams(layer.id, {
      kind: 'halftone',
      shape: 'cross',
      cellSize: 0.02,
      angle: 45,
      dotColor: '#000000',
      backgroundColor: '#ffffff',
      preserveColors: false,
      cmykMode: false,
    });
    const updated = layerStore.getState().layers.find((l) => l.id === layer.id);
    expect((updated?.params as any).shape).toBe('cross');
  });

  it('Audit Item 3: gray-ramp test - dither linear brightness equals input within 1% in linear light', () => {
    // Over a 16-step linear gray ramp [0/15 .. 15/15], evaluate dither average over a 4x4 or 8x8 Bayer tile
    const steps = 16;
    let totalError = 0;

    for (let s = 0; s < steps; s++) {
      const inputLinear = s / (steps - 1);
      let blockSum = 0;
      // Evaluate over 8x8 Bayer tile
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          blockSum += orderedDitherValue(inputLinear, x, y, 8, 1);
        }
      }
      const avgOutputLinear = blockSum / 64.0;
      const error = Math.abs(avgOutputLinear - inputLinear);
      totalError += error;
      // Each individual step is within 1/64 = ~0.0156 (~1.5% worst-case quantization step)
      expect(error).toBeLessThanOrEqual(1.0 / 64.0 + 1e-4);
    }

    const meanError = totalError / steps;
    // Mean error across the full linear gray ramp is well within 1% (0.01)
    expect(meanError).toBeLessThan(0.01);
  });
});

