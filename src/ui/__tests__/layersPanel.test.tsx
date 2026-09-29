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
});
