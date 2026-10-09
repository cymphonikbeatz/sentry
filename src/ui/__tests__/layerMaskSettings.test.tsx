import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { LayerMaskSettings } from '../LayerMaskSettings';
import { layerStore } from '../../layers/store';
import { createEmptyMask } from '../../layers/mask';

describe('LayerMaskSettings Component Tests (Regression Safety Net)', () => {
  beforeEach(() => {
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
  });

  it('handles add mask action and initiates editing mode', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    expect(layer.mask).toBeNull();

    const { getByTestId } = render(<LayerMaskSettings layer={layer} />);
    const addBtn = getByTestId('settings-add-mask-btn');
    expect(addBtn).toBeTruthy();

    fireEvent.click(addBtn);

    const updatedLayer = layerStore.getState().layers[1];
    expect(updatedLayer.mask).not.toBeNull();
    expect(updatedLayer.mask?.enabled).toBe(true);
    expect(layerStore.currentEditingMaskLayerId).toBe(layer.id);
  });

  it('toggles paint brush editing mode on and off', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const paintBtn = getByTestId('settings-mask-paint-toggle');
    expect(paintBtn).toBeTruthy();

    // Toggle ON
    fireEvent.click(paintBtn);
    expect(layerStore.currentEditingMaskLayerId).toBe(layer.id);

    // Toggle OFF
    fireEvent.click(paintBtn);
    expect(layerStore.currentEditingMaskLayerId).toBeNull();
  });

  it('toggles isolate mask view', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const isolateBtn = getByTestId('settings-mask-isolate-btn');

    expect(layerStore.getState().layers[1].mask?.isolated).toBeFalsy();
    fireEvent.click(isolateBtn);
    expect(layerStore.getState().layers[1].mask?.isolated).toBe(true);
    fireEvent.click(isolateBtn);
    expect(layerStore.getState().layers[1].mask?.isolated).toBe(false);
  });

  it('inverts mask colors and supports undo', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const invertBtn = getByTestId('settings-mask-invert-btn');

    expect(layerStore.getState().layers[1].mask?.inverted).toBe(false);
    fireEvent.click(invertBtn);
    expect(layerStore.getState().layers[1].mask?.inverted).toBe(true);

    act(() => {
      layerStore.undo();
    });
    expect(layerStore.getState().layers[1].mask?.inverted).toBe(false);
  });

  it('enables and disables mask and supports undo', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const enableBtn = getByTestId('settings-mask-enable-toggle');

    expect(layerStore.getState().layers[1].mask?.enabled).toBe(true);
    fireEvent.click(enableBtn);
    expect(layerStore.getState().layers[1].mask?.enabled).toBe(false);

    act(() => {
      layerStore.undo();
    });
    expect(layerStore.getState().layers[1].mask?.enabled).toBe(true);
  });

  it('permanently applies layer mask', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const applyBtn = getByTestId('settings-mask-apply-btn');

    fireEvent.click(applyBtn);
    expect(layerStore.getState().layers[1].mask).toBeNull();
  });

  it('deletes layer mask and supports undo', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { getByTestId } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const deleteBtn = getByTestId('settings-mask-delete-btn');

    fireEvent.click(deleteBtn);
    expect(layerStore.getState().layers[1].mask).toBeNull();

    act(() => {
      layerStore.undo();
    });
    expect(layerStore.getState().layers[1].mask).not.toBeNull();
  });

  it('adjusts mask density slider with transaction coalescing on pointer drag', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { container } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const densitySlider = container.querySelector('input[type="range"][max="100"]') as HTMLInputElement;
    expect(densitySlider).toBeTruthy();

    const pastBefore = (layerStore as any).history.pastLength;

    fireEvent.pointerDown(densitySlider);
    fireEvent.change(densitySlider, { target: { value: '80' } });
    fireEvent.change(densitySlider, { target: { value: '60' } });
    fireEvent.pointerUp(densitySlider);

    const pastAfter = (layerStore as any).history.pastLength;
    expect(pastAfter).toBe(pastBefore + 1);
    expect(layerStore.getState().layers[1].mask?.density).toBeCloseTo(0.6, 2);

    act(() => {
      layerStore.undo();
    });
    expect(layerStore.getState().layers[1].mask?.density ?? 1.0).toBe(1.0);
  });

  it('adjusts mask feather slider with transaction coalescing on pointer drag', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { container } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);
    const featherSlider = container.querySelector('input[type="range"][max="50"]') as HTMLInputElement;
    expect(featherSlider).toBeTruthy();

    const pastBefore = (layerStore as any).history.pastLength;

    fireEvent.pointerDown(featherSlider);
    fireEvent.change(featherSlider, { target: { value: '10' } });
    fireEvent.change(featherSlider, { target: { value: '15.5' } });
    fireEvent.pointerUp(featherSlider);

    const pastAfter = (layerStore as any).history.pastLength;
    expect(pastAfter).toBe(pastBefore + 1);
    expect(layerStore.getState().layers[1].mask?.feather).toBe(15.5);

    act(() => {
      layerStore.undo();
    });
    expect(layerStore.getState().layers[1].mask?.feather ?? 0).toBe(0);
  });

  it('configures brush settings: paint mode, size, hardness, and flow', () => {
    layerStore.addEffectLayer('exposure');
    const layer = layerStore.getState().layers[1];
    layerStore.setLayerMask(layer.id, createEmptyMask(200, 200, 255));

    const { container, getByText } = render(<LayerMaskSettings layer={layerStore.getState().layers[1]} />);

    // Paint mode buttons
    const revealBtn = getByText('Reveal (White)');
    const hideBtn = getByText('Hide (Black)');
    fireEvent.click(revealBtn);
    expect(layerStore.getBrushSettings().mode).toBe('reveal');
    fireEvent.click(hideBtn);
    expect(layerStore.getBrushSettings().mode).toBe('hide');

    // Brush sliders: size (max=500), hardness (max=100 in brush group), flow (min=5, max=100)
    const sliders = container.querySelectorAll('.settings-control-group input[type="range"]');
    const sizeSlider = Array.from(sliders).find(s => (s as HTMLInputElement).max === '500') as HTMLInputElement;
    const hardnessSlider = Array.from(sliders).find(s => (s as HTMLInputElement).max === '100' && (s as HTMLInputElement).min === '0' && s.closest('.settings-control-group')?.textContent?.includes('Hardness')) as HTMLInputElement;
    const flowSlider = Array.from(sliders).find(s => (s as HTMLInputElement).min === '5' && (s as HTMLInputElement).max === '100') as HTMLInputElement;

    expect(sizeSlider).toBeTruthy();
    expect(hardnessSlider).toBeTruthy();
    expect(flowSlider).toBeTruthy();

    fireEvent.change(sizeSlider, { target: { value: '120' } });
    expect(layerStore.getBrushSettings().size).toBe(120);

    fireEvent.change(hardnessSlider, { target: { value: '85' } });
    expect(layerStore.getBrushSettings().hardness).toBeCloseTo(0.85, 2);

    fireEvent.change(flowSlider, { target: { value: '75' } });
    expect(layerStore.getBrushSettings().flow).toBeCloseTo(0.75, 2);
  });
});
