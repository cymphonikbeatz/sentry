import { describe, it, expect, beforeEach } from 'vitest';
import { layerStore } from '../store';
import { createEmptyMask } from '../mask';

describe('Unsaved Changes Flag (Item D)', () => {
  beforeEach(() => {
    layerStore.newProject();
  });

  it('starts false on a new project', () => {
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('is set to true by layer addition, removal, reordering, and param edits', () => {
    expect(layerStore.hasUnsavedChanges).toBe(false);

    // 1. Add layer
    const l1 = layerStore.addEffectLayer('exposure');
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Clear and test param update
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);
    layerStore.updateParams(l1!.id, { kind: 'exposure', ev: 1.5 });
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Clear and test add image layer
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);
    const imgLayer = layerStore.addImageLayer({ name: 'Overlay', imageAssetId: 'test-1' });
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Clear and test reordering
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);
    layerStore.moveLayer(imgLayer.id, 1);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Clear and test removal
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);
    layerStore.removeLayer(imgLayer.id);
    expect(layerStore.hasUnsavedChanges).toBe(true);
  });

  it('is set to true by mask operations and layer transforms', () => {
    const l1 = layerStore.addEffectLayer('exposure')!;
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);

    layerStore.setLayerMask(l1.id, createEmptyMask(50, 50, 255));
    expect(layerStore.hasUnsavedChanges).toBe(true);

    layerStore.clearUnsavedChanges();
    layerStore.setLayerMaskDensity(l1.id, 0.5);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    layerStore.clearUnsavedChanges();
    layerStore.toggleLayerMaskInverted(l1.id);
    expect(layerStore.hasUnsavedChanges).toBe(true);
  });

  it('is NOT set by selection changes', () => {
    const l1 = layerStore.addEffectLayer('exposure')!;
    layerStore.clearUnsavedChanges();
    expect(layerStore.hasUnsavedChanges).toBe(false);

    // Changing active layer or selecting layers must NOT set hasUnsavedChanges
    layerStore.setActiveLayer(null);
    expect(layerStore.hasUnsavedChanges).toBe(false);

    layerStore.setActiveLayer(l1.id);
    expect(layerStore.hasUnsavedChanges).toBe(false);

    layerStore.selectLayer(l1.id, 'toggle');
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('is cleared by newProject() and reset()', () => {
    layerStore.addEffectLayer('exposure');
    expect(layerStore.hasUnsavedChanges).toBe(true);

    layerStore.newProject();
    expect(layerStore.hasUnsavedChanges).toBe(false);

    layerStore.addEffectLayer('exposure');
    expect(layerStore.hasUnsavedChanges).toBe(true);

    layerStore.reset();
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('does NOT enter undo history as a state property', () => {
    layerStore.addEffectLayer('exposure');
    const state = layerStore.getState();
    // hasUnsavedChanges is a store-level tracking flag, NOT part of LayerStackState
    expect((state as any).hasUnsavedChanges).toBeUndefined();
    expect((state as any).isDirty).toBeUndefined();
  });
});
