import { describe, it, expect } from 'vitest';
import {
  createInitialStack,
  Layer,
} from '../types';
import {
  addLayer,
  removeLayer,
  duplicateLayer,
  moveLayer,
  moveLayers,
  selectLayer,
  setVisible,
  setOpacity,
  setBlendMode,
  updateParams,
  renameLayer,
} from '../ops';

describe('LayerStack Operations (Pure Logic & Immutability)', () => {
  it('creates initial stack with immutable background layer', () => {
    const stack = createInitialStack();
    expect(stack.layers.length).toBe(1);
    expect(stack.layers[0].type).toBe('image');
    expect(stack.layers[0].name).toBe('Background');
    expect(stack.activeLayerId).toBe(stack.layers[0].id);
  });

  it('addLayer appends to the top and preserves structural sharing of previous layers', () => {
    const initial = createInitialStack();
    const newLayer: Layer = {
      id: 'layer-exposure-1',
      type: 'effect',
      effectId: 'exposure',
      name: 'Exposure 1',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 1.2 },
      seed: 1,
      mask: null,
    };

    const next = addLayer(initial, newLayer);

    expect(next.layers.length).toBe(2);
    expect(next.layers[0]).toBe(initial.layers[0]); // Structural sharing
    expect(next.layers[1]).toBe(newLayer);
    expect(next.activeLayerId).toBe(newLayer.id);
    expect(initial.layers.length).toBe(1); // Original unchanged
  });

  it('addLayer cannot insert before index 1 (background is always index 0)', () => {
    const initial = createInitialStack();
    const layer1: Layer = {
      id: 'l1',
      type: 'effect',
      name: 'L1',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 0 },
      seed: 0,
      mask: null,
    };

    const next = addLayer(initial, layer1, 0); // Attempt to place at 0
    expect(next.layers[0].name).toBe('Background');
    expect(next.layers[1]).toBe(layer1);
  });

  it('removeLayer removes specified layer and preserves remaining layers', () => {
    let stack = createInitialStack();
    const layer1: Layer = {
      id: 'l1',
      type: 'effect',
      name: 'L1',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 0 },
      seed: 0,
      mask: null,
    };
    const layer2: Layer = {
      id: 'l2',
      type: 'effect',
      name: 'L2',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'solid_color', color: '#ff8a4c' },
      seed: 0,
      mask: null,
    };

    stack = addLayer(stack, layer1);
    stack = addLayer(stack, layer2);
    expect(stack.layers.length).toBe(3);

    const next = removeLayer(stack, 'l1');
    expect(next.layers.length).toBe(2);
    expect(next.layers[0]).toBe(stack.layers[0]);
    expect(next.layers[1]).toBe(stack.layers[2]); // l2 preserved
    expect(stack.layers.length).toBe(3); // old unchanged
  });

  it('removeLayer CANNOT remove the Background layer', () => {
    const stack = createInitialStack();
    const bgId = stack.layers[0].id;
    const attempt = removeLayer(stack, bgId);
    expect(attempt).toBe(stack);
    expect(attempt.layers.length).toBe(1);
    expect(attempt.layers[0].id).toBe(bgId);
  });

  it('duplicateLayer clones layer with new id and inserts directly above', () => {
    let stack = createInitialStack();
    const layer1: Layer = {
      id: 'l1',
      type: 'effect',
      name: 'Solid Color',
      visible: true,
      opacity: 0.8,
      blendMode: 'Screen',
      params: { kind: 'solid_color', color: '#ff8a4c' },
      seed: 42,
      mask: null,
    };
    stack = addLayer(stack, layer1);

    const next = duplicateLayer(stack, 'l1');
    expect(next.layers.length).toBe(3);
    expect(next.layers[1].id).toBe('l1');
    expect(next.layers[2].id).not.toBe('l1');
    expect(next.layers[2].name).toBe('Solid Color Copy');
    expect(next.layers[2].opacity).toBe(0.8);
    expect(next.layers[2].blendMode).toBe('Screen');
    expect(next.activeLayerId).toBe(next.layers[2].id);
  });

  it('duplicateLayer CANNOT duplicate the Background layer', () => {
    const stack = createInitialStack();
    const bgId = stack.layers[0].id;
    const attempt = duplicateLayer(stack, bgId);
    expect(attempt).toBe(stack);
    expect(attempt.layers.length).toBe(1);
  });

  it('moveLayer reorders layers and prevents moving Background or below index 1', () => {
    let stack = createInitialStack();
    const l1: Layer = {
      id: 'l1',
      type: 'effect',
      name: 'L1',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 1 },
      seed: 1,
      mask: null,
    };
    const l2: Layer = {
      id: 'l2',
      type: 'effect',
      name: 'L2',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 2 },
      seed: 2,
      mask: null,
    };
    const l3: Layer = {
      id: 'l3',
      type: 'effect',
      name: 'L3',
      visible: true,
      opacity: 1,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 3 },
      seed: 3,
      mask: null,
    };

    stack = addLayer(stack, l1);
    stack = addLayer(stack, l2);
    stack = addLayer(stack, l3);
    // Stack order: [Background, L1, L2, L3]

    // Move L3 down to index 1 (directly above background)
    const moved = moveLayer(stack, 'l3', 1);
    expect(moved.layers.map((l) => l.name)).toEqual(['Background', 'L3', 'L1', 'L2']);

    // Attempt to move Background (id 0) -> no-op
    const moveBg = moveLayer(moved, moved.layers[0].id, 2);
    expect(moveBg).toBe(moved);

    // Attempt to move L1 to index 0 -> clamped to index 1
    const moveL1To0 = moveLayer(moved, 'L1', 0);
    expect(moveL1To0.layers[0].name).toBe('Background');
  });

  it('setVisible, setOpacity, setBlendMode, and updateParams return new stack with structural sharing', () => {
    let stack = createInitialStack();
    const layer: Layer = {
      id: 'test-layer',
      type: 'effect',
      name: 'Effect',
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      params: { kind: 'exposure', ev: 0 },
      seed: 0,
      mask: null,
    };
    stack = addLayer(stack, layer);

    const s1 = setVisible(stack, 'test-layer', false);
    expect(s1.layers[1].visible).toBe(false);
    expect(s1.layers[0]).toBe(stack.layers[0]); // Background untouched

    const s2 = setOpacity(s1, 'test-layer', 0.42);
    expect(s2.layers[1].opacity).toBe(0.42);

    const s3 = setBlendMode(s2, 'test-layer', 'Multiply');
    expect(s3.layers[1].blendMode).toBe('Multiply');

    const s4 = updateParams(s3, 'test-layer', { kind: 'exposure', ev: 2.5 });
    expect(s4.layers[1].params).toEqual({ kind: 'exposure', ev: 2.5 });
  });

  it('renameLayer allows renaming any layer including Background, but preserves id and locks', () => {
    let stack = createInitialStack();
    expect(stack.layers[0].name).toBe('Background');

    // Rename Background
    const renamedBg = renameLayer(stack, stack.layers[0].id, 'Original Photo');
    expect(renamedBg.layers[0].name).toBe('Original Photo');
    expect(renamedBg.layers[0].id).toBe(stack.layers[0].id);

    // Empty or whitespace-only name is ignored
    const noOp = renameLayer(renamedBg, stack.layers[0].id, '   ');
    expect(noOp).toBe(renamedBg);
  });

  it('toggleAllEffects hides all non-background layers and then restores each prior state accurately', async () => {
    const { LayerStore } = await import('../store');
    const store = new LayerStore();
    store.addEffectLayer('split_tone');
    store.addEffectLayer('bloom');
    store.addEffectLayer('vignette');

    // Currently: Background (true), Split Tone (true), Bloom (true), Vignette (true)
    // Manually hide Bloom to test non-uniform prior state
    const layers = store.getState().layers;
    store.setVisible(layers[2].id, false); // Bloom hidden

    expect(store.getState().layers[0].visible).toBe(true);
    expect(store.getState().layers[1].visible).toBe(true);
    expect(store.getState().layers[2].visible).toBe(false);
    expect(store.getState().layers[3].visible).toBe(true);

    // Toggle all effects: hides all non-background layers to compare against original
    store.toggleAllEffects();
    expect(store.isComparingOriginal).toBe(true);
    expect(store.getState().layers[0].visible).toBe(true); // Background remains visible
    expect(store.getState().layers[1].visible).toBe(false);
    expect(store.getState().layers[2].visible).toBe(false);
    expect(store.getState().layers[3].visible).toBe(false);

    // Toggle all effects again: restores each layer's prior visibility (Bloom must remain false!)
    store.toggleAllEffects();
    expect(store.isComparingOriginal).toBe(false);
    expect(store.getState().layers[0].visible).toBe(true);
    expect(store.getState().layers[1].visible).toBe(true);
    expect(store.getState().layers[2].visible).toBe(false); // Exactly restored to prior false
    expect(store.getState().layers[3].visible).toBe(true);
  });

  describe('Multi-Layer Selection & Drag-and-Drop Reordering (Tasks 6 & 7)', () => {
    it('selectLayer supports single selection', () => {
      let stack = createInitialStack();
      const l1: Layer = { id: 'l1', type: 'effect', name: 'L1', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 1, mask: null };
      const l2: Layer = { id: 'l2', type: 'effect', name: 'L2', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 2, mask: null };
      stack = addLayer(stack, l1);
      stack = addLayer(stack, l2);

      const s1 = selectLayer(stack, 'l1', 'single');
      expect(s1.activeLayerId).toBe('l1');
      expect(s1.selectedLayerIds).toEqual(['l1']);

      const s2 = selectLayer(s1, 'l2', 'single');
      expect(s2.activeLayerId).toBe('l2');
      expect(s2.selectedLayerIds).toEqual(['l2']);
    });

    it('selectLayer supports toggle selection (Cmd/Ctrl+click)', () => {
      let stack = createInitialStack();
      const l1: Layer = { id: 'l1', type: 'effect', name: 'L1', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 1, mask: null };
      const l2: Layer = { id: 'l2', type: 'effect', name: 'L2', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 2, mask: null };
      stack = addLayer(stack, l1);
      stack = addLayer(stack, l2);

      // Initially active/selected is l2
      const s1 = selectLayer(stack, 'l1', 'toggle');
      expect(s1.selectedLayerIds).toContain('l1');
      expect(s1.selectedLayerIds).toContain('l2');
      expect(s1.selectedLayerIds.length).toBe(2);

      // Toggling l1 again deselects it
      const s2 = selectLayer(s1, 'l1', 'toggle');
      expect(s2.selectedLayerIds).toEqual(['l2']);

      // Attempting to deselect the last remaining layer is prevented
      const s3 = selectLayer(s2, 'l2', 'toggle');
      expect(s3.selectedLayerIds).toEqual(['l2']);
    });

    it('selectLayer supports contiguous range selection (Shift+click)', () => {
      let stack = createInitialStack();
      const l1: Layer = { id: 'l1', type: 'effect', name: 'L1', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 1, mask: null };
      const l2: Layer = { id: 'l2', type: 'effect', name: 'L2', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 2, mask: null };
      const l3: Layer = { id: 'l3', type: 'effect', name: 'L3', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 3, mask: null };
      stack = addLayer(stack, l1);
      stack = addLayer(stack, l2);
      stack = addLayer(stack, l3);

      // Stack: [bg, l1, l2, l3]
      // Set active to l1
      const s1 = selectLayer(stack, 'l1', 'single');
      // Shift-click l3: range should select [l1, l2, l3]
      const s2 = selectLayer(s1, 'l3', 'range');
      expect(s2.selectedLayerIds).toEqual(['l1', 'l2', 'l3']);
      expect(s2.activeLayerId).toBe('l3');
    });

    it('moveLayers preserves relative order of selected layers and locks background at index 0', () => {
      let stack = createInitialStack();
      const bgId = stack.layers[0].id;
      const l1: Layer = { id: 'l1', type: 'effect', name: 'L1', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 1, mask: null };
      const l2: Layer = { id: 'l2', type: 'effect', name: 'L2', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 2, mask: null };
      const l3: Layer = { id: 'l3', type: 'effect', name: 'L3', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 3, mask: null };
      const l4: Layer = { id: 'l4', type: 'effect', name: 'L4', visible: true, opacity: 1, blendMode: 'Normal', params: { kind: 'exposure', ev: 0 }, seed: 4, mask: null };
      stack = addLayer(stack, l1);
      stack = addLayer(stack, l2);
      stack = addLayer(stack, l3);
      stack = addLayer(stack, l4);

      // Current stack: [bg, l1, l2, l3, l4]
      // Move [l1, l2] to target index 4 (above l4)
      const movedUp = moveLayers(stack, ['l1', 'l2'], 4);
      expect(movedUp.layers.map((l) => l.id)).toEqual([bgId, 'l3', 'l4', 'l1', 'l2']);

      // Move [l1, l2] back down to index 1 (above bg)
      const movedDown = moveLayers(movedUp, ['l1', 'l2'], 1);
      expect(movedDown.layers.map((l) => l.id)).toEqual([bgId, 'l1', 'l2', 'l3', 'l4']);

      // Attempting to move background layer is completely ignored
      const tryMoveBg = moveLayers(stack, [bgId], 2);
      expect(tryMoveBg).toBe(stack);

      // Attempting to move layers below index 1 is clamped to index 1 (cannot displace Background)
      const clampToBg = moveLayers(stack, ['l3'], 0);
      expect(clampToBg.layers[0].id).toBe(bgId);
      expect(clampToBg.layers[1].id).toBe('l3');
    });
  });
});


