import { describe, it, expect, beforeEach } from 'vitest';
import {
  createEmptyMask,
  cloneMask,
  toggleMaskEnabled,
  toggleMaskInverted,
  createMaskFromRgba,
  paintStrokeSegment,
  downsampleMask,
  BrushParams,
} from '../mask';
import { layerStore } from '../store';
import { createInitialStack } from '../types';

describe('Layer Masking Engine & Ops (Phase 4 Task 1)', () => {
  beforeEach(() => {
    layerStore.reset(createInitialStack());
  });

  it('creates an empty mask default to fully opaque (white = 255)', () => {
    const mask = createEmptyMask(100, 100);
    expect(mask.width).toBe(100);
    expect(mask.height).toBe(100);
    expect(mask.data.length).toBe(10000);
    expect(mask.enabled).toBe(true);
    expect(mask.inverted).toBe(false);
    // Every pixel is 255
    expect(mask.data[0]).toBe(255);
    expect(mask.data[5000]).toBe(255);
    expect(mask.data[9999]).toBe(255);
  });

  it('toggles mask enabled and inverted properties immutably', () => {
    const mask = createEmptyMask(10, 10);
    const disabled = toggleMaskEnabled(mask);
    expect(disabled.enabled).toBe(false);
    expect(mask.enabled).toBe(true); // Original untouched

    const inverted = toggleMaskInverted(mask);
    expect(inverted.inverted).toBe(true);
    expect(mask.inverted).toBe(false);
  });

  it('accurately converts RGBA image to R8 grayscale luminance mask', () => {
    // 2x2 test image with primary colors
    // Pixel 0 (Red): (255, 0, 0, 255) -> 0.2126 * 255 = 54
    // Pixel 1 (Green): (0, 255, 0, 255) -> 0.7152 * 255 = 182
    // Pixel 2 (Blue): (0, 0, 255, 255) -> 0.0722 * 255 = 18
    // Pixel 3 (White): (255, 255, 255, 255) -> 255
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      255, 255, 255, 255,
    ]);

    const mask = createMaskFromRgba(rgba, 2, 2, 2, 2);
    expect(mask.data[0]).toBe(Math.round(0.2126 * 255)); // 54
    expect(mask.data[1]).toBe(Math.round(0.7152 * 255)); // 182
    expect(mask.data[2]).toBe(Math.round(0.0722 * 255)); // 18
    expect(mask.data[3]).toBe(255);
  });

  it('scales mask resolution between export resolution and interactive proxy without distortion', () => {
    const exportW = 1000;
    const exportH = 1000;
    const mask = createEmptyMask(exportW, exportH, 255);

    // Paint a solid black square (hide) in the center 200x200 area: [400..600, 400..600]
    for (let y = 400; y < 600; y++) {
      for (let x = 400; x < 600; x++) {
        mask.data[y * exportW + x] = 0;
      }
    }

    // Downsample to a 200x200 proxy
    const proxyW = 200;
    const proxyH = 200;
    const downsampled = downsampleMask(mask, proxyW, proxyH);
    expect(downsampled.length).toBe(proxyW * proxyH);

    // Center pixel of proxy (100, 100) corresponds to export (500, 500) which was 0
    const centerProxyVal = downsampled[100 * proxyW + 100];
    expect(centerProxyVal).toBe(0);

    // Corner pixel of proxy (10, 10) corresponds to export (50, 50) which was 255
    const cornerProxyVal = downsampled[10 * proxyW + 10];
    expect(cornerProxyVal).toBe(255);
  });

  it('coalesces an entire brush stroke (pointerdown to pointerup) into exactly ONE undo step', () => {
    // Add an effect layer to attach mask
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    expect(layer).toBeDefined();

    const initialMask = createEmptyMask(100, 100, 255);
    layerStore.setLayerMask(layer.id, initialMask);

    const brush: BrushParams = {
      size: 20,
      hardness: 0.8,
      flow: 1.0,
      isReveal: false, // Paint black to hide
    };

    // Begin paint transaction (pointerdown)
    layerStore.beginTransaction();

    // Simulate 5 pointermove stroke segments
    let currentMask = cloneMask(layerStore.getState().layers[1].mask!);
    paintStrokeSegment(currentMask, 10, 10, 20, 20, brush);
    layerStore.setLayerMask(layer.id, currentMask);

    currentMask = cloneMask(layerStore.getState().layers[1].mask!);
    paintStrokeSegment(currentMask, 20, 20, 30, 30, brush);
    layerStore.setLayerMask(layer.id, currentMask);

    currentMask = cloneMask(layerStore.getState().layers[1].mask!);
    paintStrokeSegment(currentMask, 30, 30, 40, 40, brush);
    layerStore.setLayerMask(layer.id, currentMask);

    // Commit transaction on pointerup / lostpointercapture / window blur
    layerStore.commit();

    // Verify center of painted stroke is masked out (value is 0)
    const committedMask = layerStore.getState().layers[1].mask!;
    expect(committedMask.data[20 * 100 + 20]).toBe(0);

    // Undo should revert the ENTIRE stroke back to the initial all-white mask in ONE step!
    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();

    const undoneMask = layerStore.getState().layers[1].mask!;
    expect(undoneMask.data[20 * 100 + 20]).toBe(255); // Reverted!

    // Redo restores the entire stroke in ONE step
    expect(layerStore.canRedo).toBe(true);
    layerStore.redo();

    const redoneMask = layerStore.getState().layers[1].mask!;
    expect(redoneMask.data[20 * 100 + 20]).toBe(0);
  });

  it('supports Photoshop Layer Mask properties: density, feather, isolate, link, and apply', () => {
    layerStore.addEffectLayer('solid_color');
    const layer = layerStore.getState().layers[1];
    const mask = createEmptyMask(50, 50, 255);
    layerStore.setLayerMask(layer.id, mask);

    // Density (0..1)
    layerStore.setLayerMaskDensity(layer.id, 0.65);
    expect(layerStore.getState().layers[1].mask?.density).toBe(0.65);

    // Feather (0..100px)
    layerStore.setLayerMaskFeather(layer.id, 8.5);
    expect(layerStore.getState().layers[1].mask?.feather).toBe(8.5);

    // Isolate (view mask directly on canvas in grayscale)
    layerStore.toggleLayerMaskIsolated(layer.id);
    expect(layerStore.getState().layers[1].mask?.isolated).toBe(true);
    layerStore.toggleLayerMaskIsolated(layer.id);
    expect(layerStore.getState().layers[1].mask?.isolated).toBe(false);

    // Link (transforms with layer)
    layerStore.toggleLayerMaskLinked(layer.id);
    expect(layerStore.getState().layers[1].mask?.linked).toBe(false);

    // Apply (permanently bakes and removes mask from layer)
    layerStore.applyLayerMask(layer.id);
    expect(layerStore.getState().layers[1].mask).toBeNull();
  });
});

