import { describe, it, expect } from 'vitest';
import { createInitialStack } from '../types';
import {
  createImageLayer,
  addLayer,
  removeLayer,
  updateParams,
  duplicateLayer,
} from '../ops';
import { ImageLayerEffect } from '../../effects/composite/imageLayer';

describe('Image Layer Operations (Task 3)', () => {
  it('creates image layer with required defaults (blend Normal, opacity 1.0, fit cover)', () => {
    const imgLayer = createImageLayer('Second Photo', 'asset-123');
    expect(imgLayer.type).toBe('image_layer');
    expect(imgLayer.effectId).toBe('image_layer');
    expect(imgLayer.name).toBe('Second Photo');
    expect(imgLayer.blendMode).toBe('Normal');
    expect(imgLayer.opacity).toBe(1.0);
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

  it('supports multiple simultaneous Image Layers with independent params (Task 2)', () => {
    let state = createInitialStack();
    const layer1 = createImageLayer('Texture A', 'asset-a');
    const layer2 = createImageLayer('Texture B', 'asset-b');

    state = addLayer(state, layer1);
    state = addLayer(state, layer2);

    expect(state.layers.length).toBe(3);
    expect(state.layers[1].id).toBe(layer1.id);
    expect(state.layers[2].id).toBe(layer2.id);

    // Each layer has independent params
    state = updateParams(state, layer1.id, {
      kind: 'image_layer',
      scale: 1.2,
      offsetX: 0.1,
      offsetY: 0.0,
      rotation: 0,
      fit: 'cover',
      imageAssetId: 'asset-a',
    });

    state = updateParams(state, layer2.id, {
      kind: 'image_layer',
      scale: 0.8,
      offsetX: -0.2,
      offsetY: 0.1,
      rotation: 90,
      fit: 'cover',
      imageAssetId: 'asset-b',
    });

    expect((state.layers[1].params as any).scale).toBe(1.2);
    expect((state.layers[2].params as any).scale).toBe(0.8);
    expect((state.layers[2].params as any).rotation).toBe(90);

    // Removing layer 1 leaves layer 2 intact
    state = removeLayer(state, layer1.id);
    expect(state.layers.length).toBe(2);
    expect(state.layers[1].id).toBe(layer2.id);
    expect((state.layers[1].params as any).imageAssetId).toBe('asset-b');
  });

  it('supports Photoshop-grade Transform parameters: scaleX, scaleY, flipH, flipV, maintainAspectRatio', () => {
    let state = createInitialStack();
    const layer = createImageLayer('Free Transform Test');
    state = addLayer(state, layer);

    state = updateParams(state, layer.id, {
      kind: 'image_layer',
      scale: 1.0,
      scaleX: 1.25,
      scaleY: 0.75,
      offsetX: 0.05,
      offsetY: -0.1,
      rotation: 30,
      flipH: true,
      flipV: false,
      maintainAspectRatio: false,
      fit: 'none',
    });

    const updated = state.layers[1].params as any;
    expect(updated.scaleX).toBe(1.25);
    expect(updated.scaleY).toBe(0.75);
    expect(updated.flipH).toBe(true);
    expect(updated.flipV).toBe(false);
    expect(updated.maintainAspectRatio).toBe(false);
    expect(updated.fit).toBe('none');
  });

  it('supports float rotation to 2 decimal places with step 0.01 in paramSchema', () => {
    const effect = new ImageLayerEffect();
    const rotParam = effect.paramSchema.find((p) => p.key === 'rotation');
    expect(rotParam).toBeDefined();
    expect((rotParam as any)?.step).toBe(0.01);

    let state = createInitialStack();
    const layer = createImageLayer('Float Rotation Test');
    state = addLayer(state, layer);

    state = updateParams(state, layer.id, {
      kind: 'image_layer',
      scale: 1.0,
      offsetX: 0.0,
      offsetY: 0.0,
      rotation: -1.25,
    });
    expect((state.layers[1].params as any).rotation).toBe(-1.25);
  });
});


