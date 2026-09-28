import { describe, it, expect } from 'vitest';
import { createInitialStack } from '../types';
import {
  createImageLayer,
  addLayer,
  removeLayer,
  updateParams,
  duplicateLayer,
} from '../ops';

describe('Image Layer Operations (Task 3)', () => {
  it('creates image layer with required defaults (blend Screen, opacity 0.55, fit cover)', () => {
    const imgLayer = createImageLayer('Second Photo', 'asset-123');
    expect(imgLayer.type).toBe('image_layer');
    expect(imgLayer.effectId).toBe('image_layer');
    expect(imgLayer.name).toBe('Second Photo');
    expect(imgLayer.blendMode).toBe('Screen');
    expect(imgLayer.opacity).toBe(0.55);
    expect(imgLayer.params.kind).toBe('image_layer');
    expect((imgLayer.params as any).fit).toBe('cover');
    expect((imgLayer.params as any).scale).toBe(1.0);
    expect((imgLayer.params as any).offsetX).toBe(0.0);
    expect((imgLayer.params as any).offsetY).toBe(0.0);
    expect((imgLayer.params as any).imageAssetId).toBe('asset-123');
  });

  it('adds, modifies, duplicates, and removes image layers while preserving background', () => {
    let state = createInitialStack();
    const bgId = state.layers[0].id;

    const layer1 = createImageLayer('Overlay 1');
    state = addLayer(state, layer1);
    expect(state.layers.length).toBe(2);
    expect(state.layers[1].id).toBe(layer1.id);

    // Update params
    state = updateParams(state, layer1.id, {
      kind: 'image_layer',
      scale: 1.5,
      offsetX: 0.1,
      offsetY: -0.2,
      rotation: 45,
      fit: 'cover',
    });
    expect((state.layers[1].params as any).scale).toBe(1.5);
    expect((state.layers[1].params as any).rotation).toBe(45);

    // Duplicate
    state = duplicateLayer(state, layer1.id);
    expect(state.layers.length).toBe(3);
    expect(state.layers[2].name).toBe('Overlay 1 Copy');

    // Remove duplicated layer
    state = removeLayer(state, state.layers[2].id);
    expect(state.layers.length).toBe(2);

    // Remove first image layer
    state = removeLayer(state, layer1.id);
    expect(state.layers.length).toBe(1);
    expect(state.layers[0].id).toBe(bgId);

    // Attempting to remove background is blocked
    state = removeLayer(state, bgId);
    expect(state.layers.length).toBe(1);
    expect(state.layers[0].id).toBe(bgId);
  });
});
