import { describe, it, expect, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { LayersPanel } from '../LayersPanel';
import { layerStore } from '../../layers/store';

describe('LayersPanel Component - Layer Name & Rename Regression Tests (Task 0a)', () => {
  beforeEach(() => {
    // Reset layerStore to a known clean initial state with Background + 1 effect
    layerStore.newProject();
  });

  it('renders layer name text node in the DOM for all layers including Background', () => {
    const { container } = render(<LayersPanel />);

    const state = layerStore.getState();
    expect(state.layers.length).toBeGreaterThanOrEqual(1);

    // Verify for every layer in the stack that its name text is rendered in the DOM
    for (const layer of state.layers) {
      const nameElem = container.querySelector(`[data-testid="layer-name-${layer.id}"]`);
      expect(nameElem, `Expected layer-name node for layer ${layer.id} (${layer.name}) to exist`).not.toBeNull();
      expect(nameElem?.textContent).toBe(layer.name);

      // Verify full name on hover / title attribute is present
      expect(nameElem?.getAttribute('title')).toBe(layer.name);
    }
  });

  it('allows double-click to rename on an effect layer and commits the change', () => {
    // Add an effect layer so we have an effect layer above background
    layerStore.addEffectLayer('exposure');
    const state = layerStore.getState();
    const effectLayer = state.layers.find((l) => l.effectId === 'exposure')!;
    expect(effectLayer).toBeDefined();

    const { container } = render(<LayersPanel />);

    // Locate the name element for this layer
    const nameElem = container.querySelector(`[data-testid="layer-name-${effectLayer.id}"]`);
    expect(nameElem).not.toBeNull();

    // Double-click to start rename
    fireEvent.doubleClick(nameElem!);

    // Input element should now be visible in DOM
    const inputElem = container.querySelector(`[data-testid="layer-rename-input-${effectLayer.id}"]`) as HTMLInputElement;
    expect(inputElem).not.toBeNull();
    expect(inputElem.value).toBe(effectLayer.name);

    // Change input value and commit with Enter
    fireEvent.change(inputElem, { target: { value: 'High Contrast Boost' } });
    fireEvent.keyDown(inputElem, { key: 'Enter', code: 'Enter' });

    // Assert that the store has been updated
    const updatedState = layerStore.getState();
    const updatedLayer = updatedState.layers.find((l) => l.id === effectLayer.id)!;
    expect(updatedLayer.name).toBe('High Contrast Boost');

    // Assert the DOM now displays the updated name
    const updatedNameElem = container.querySelector(`[data-testid="layer-name-${effectLayer.id}"]`);
    expect(updatedNameElem?.textContent).toBe('High Contrast Boost');
    expect(updatedNameElem?.getAttribute('title')).toBe('High Contrast Boost');
  });

  it('allows double-click to rename on the Background layer and commits the change', () => {
    const state = layerStore.getState();
    const bgLayer = state.layers[0];
    expect(bgLayer).toBeDefined();

    const { container } = render(<LayersPanel />);

    const bgNameElem = container.querySelector(`[data-testid="layer-name-${bgLayer.id}"]`);
    expect(bgNameElem).not.toBeNull();
    expect(bgNameElem?.textContent).toBe(bgLayer.name);

    // Double-click to rename background
    fireEvent.doubleClick(bgNameElem!);

    const inputElem = container.querySelector(`[data-testid="layer-rename-input-${bgLayer.id}"]`) as HTMLInputElement;
    expect(inputElem).not.toBeNull();
    expect(inputElem.value).toBe(bgLayer.name);

    // Change input value and commit via blur
    fireEvent.change(inputElem, { target: { value: 'Master Plate RAW' } });
    fireEvent.blur(inputElem);

    // Assert store updated
    const updatedBg = layerStore.getState().layers[0];
    expect(updatedBg.name).toBe('Master Plate RAW');

    // Assert DOM updated
    const updatedNameElem = container.querySelector(`[data-testid="layer-name-${bgLayer.id}"]`);
    expect(updatedNameElem?.textContent).toBe('Master Plate RAW');
  });

  it('cancels rename on Escape key without modifying the layer name', () => {
    const state = layerStore.getState();
    const bgLayer = state.layers[0];
    const originalName = bgLayer.name;

    const { container } = render(<LayersPanel />);

    const bgNameElem = container.querySelector(`[data-testid="layer-name-${bgLayer.id}"]`);
    fireEvent.doubleClick(bgNameElem!);

    const inputElem = container.querySelector(`[data-testid="layer-rename-input-${bgLayer.id}"]`) as HTMLInputElement;
    fireEvent.change(inputElem, { target: { value: 'Aborted Name' } });
    fireEvent.keyDown(inputElem, { key: 'Escape', code: 'Escape' });

    // Store should remain untouched
    expect(layerStore.getState().layers[0].name).toBe(originalName);
  });

  it('renders dual thumbnail when layer has a mask and supports toggle/invert', () => {
    // Add effect layer and attach a mask
    layerStore.addEffectLayer('exposure');
    const state = layerStore.getState();
    const effectLayer = state.layers.find((l) => l.effectId === 'exposure')!;
    
    // Add mask to this layer
    const mask = {
      id: 'test-mask-1',
      width: 64,
      height: 64,
      data: new Uint8Array(64 * 64).fill(255),
      enabled: true,
      inverted: false,
    };
    layerStore.setLayerMask(effectLayer.id, mask);

    const { container } = render(<LayersPanel />);

    // Check layer thumbnail and mask thumbnail exist
    const layerThumb = container.querySelector(`[data-testid="layer-thumb-${effectLayer.id}"]`);
    const maskThumb = container.querySelector(`[data-testid="mask-thumb-${effectLayer.id}"]`);
    expect(layerThumb).not.toBeNull();
    expect(maskThumb).not.toBeNull();

    // Invert mask
    const invertBtn = container.querySelector(`[data-testid="mask-invert-${effectLayer.id}"]`);
    expect(invertBtn).not.toBeNull();
    fireEvent.click(invertBtn!);
    expect(layerStore.getState().layers.find((l) => l.id === effectLayer.id)?.mask?.inverted).toBe(true);

    // Toggle mask enabled/disabled
    const toggleBtn = container.querySelector(`[data-testid="mask-toggle-${effectLayer.id}"]`);
    expect(toggleBtn).not.toBeNull();
    fireEvent.click(toggleBtn!);
    expect(layerStore.getState().layers.find((l) => l.id === effectLayer.id)?.mask?.enabled).toBe(false);
  });

  it('adjusts layer opacity when swiping on the opacity slider using trackpad gestures (wheel)', () => {
    layerStore.addEffectLayer('exposure');
    const state = layerStore.getState();
    const effectLayer = state.layers.find((l) => l.effectId === 'exposure')!;
    // Default opacity is 1 (100%)
    expect(effectLayer.opacity).toBe(1);

    const { container } = render(<LayersPanel />);
    const opacityContainer = container.querySelector(`[data-testid="layer-opacity-container-${effectLayer.id}"]`);
    expect(opacityContainer).not.toBeNull();

    // Swipe down / decrease opacity (deltaY > 0 -> delta = -deltaY)
    fireEvent.wheel(opacityContainer!, { deltaX: 0, deltaY: 50 });
    const midState = layerStore.getState();
    const updatedLayer = midState.layers.find((l) => l.id === effectLayer.id)!;
    expect(updatedLayer.opacity).toBeLessThan(1);
    expect(updatedLayer.opacity).toBeGreaterThan(0);

    // Swipe right / increase opacity (deltaX > 0)
    fireEvent.wheel(opacityContainer!, { deltaX: 100, deltaY: 0 });
    const afterSwipeRight = layerStore.getState().layers.find((l) => l.id === effectLayer.id)!;
    expect(afterSwipeRight.opacity).toBeGreaterThan(updatedLayer.opacity);
  });

  it('supports click and drag reordering of layers using pointer events', () => {
    // Add two effect layers so we have: Background (index 0), exposure (index 1), curves (index 2)
    layerStore.addEffectLayer('exposure');
    layerStore.addEffectLayer('curves');

    const initialState = layerStore.getState();
    const bgLayer = initialState.layers[0];
    const expLayer = initialState.layers[1];
    const curvesLayer = initialState.layers[2];
    expect(curvesLayer.effectId).toBe('curves');
    expect(expLayer.effectId).toBe('exposure');

    const { container } = render(<LayersPanel />);

    const expRow = container.querySelector(`[data-testid="layer-row-${expLayer.id}"]`) as HTMLElement;
    const curvesRow = container.querySelector(`[data-testid="layer-row-${curvesLayer.id}"]`) as HTMLElement;
    expect(expRow).not.toBeNull();
    expect(curvesRow).not.toBeNull();

    // Mock getBoundingClientRect and document.elementFromPoint
    curvesRow.getBoundingClientRect = () => ({
      top: 10,
      bottom: 40,
      left: 0,
      right: 200,
      width: 200,
      height: 30,
      x: 0,
      y: 10,
      toJSON: () => {},
    });

    const origElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = (_x: number, y: number) => {
      if (y >= 10 && y <= 40) {
        return curvesRow;
      }
      return null;
    };

    try {
      // 1. Pointer down on expRow
      fireEvent.pointerDown(expRow, { button: 0, pointerId: 1, clientX: 50, clientY: 50 });

      // 2. Pointer move > 4px to initiate drag
      fireEvent.pointerMove(expRow, { button: 0, pointerId: 1, clientX: 50, clientY: 20 });

      // In happy-dom, curvesRow is returned by elementFromPoint
      // Top half of curvesRow (y=20 < 10 + 15=25) -> 'above' curvesRow
      // 3. Pointer up to drop
      fireEvent.pointerUp(expRow, { button: 0, pointerId: 1, clientX: 50, clientY: 20 });

      // After dropping above curvesLayer:
      // stackIndex should be: [Background, curves, exposure]
      const finalState = layerStore.getState();
      expect(finalState.layers[0].id).toBe(bgLayer.id);
      expect(finalState.layers[1].id).toBe(curvesLayer.id);
      expect(finalState.layers[2].id).toBe(expLayer.id);
    } finally {
      document.elementFromPoint = origElementFromPoint;
    }
  });
});

