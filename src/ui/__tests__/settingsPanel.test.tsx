import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { SettingsPanel } from '../SettingsPanel';
import { layerStore } from '../../layers/store';
import { effectRegistry } from '../../effects/registry';

describe('SettingsPanel Component Tests (Tasks 2, 4, 5, 9)', () => {
  beforeEach(() => {
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
  });

  it('resets effect parameters to defined defaults when clicking Reset button (Task 9)', () => {
    // Add an exposure layer
    layerStore.addEffectLayer('exposure');
    const state = layerStore.getState();
    const layer = state.layers[1];
    expect(layer).toBeDefined();

    // Mutate the exposure param
    layerStore.updateParams(layer.id, { kind: 'exposure', ev: 2.75 });
    expect((layerStore.getState().layers[1].params as any).ev).toBe(2.75);

    const { getByTestId } = render(<SettingsPanel />);

    const resetBtn = getByTestId('effect-reset-btn');
    expect(resetBtn).not.toBeNull();

    // Click reset
    fireEvent.click(resetBtn);

    // Verify layer is still present (not removed)
    const updatedLayers = layerStore.getState().layers;
    expect(updatedLayers.length).toBe(2);
    expect(updatedLayers[1].id).toBe(layer.id);

    // Verify params match the registry defaultParams
    const defaultParams = effectRegistry['exposure'].defaultParams;
    expect((updatedLayers[1].params as any).ev).toBe((defaultParams as any).ev);
  });

  it('allows direct numeric input with Enter/blur commit and clamps to bounds (Task 5)', () => {
    layerStore.addEffectLayer('exposure');
    const { getByTestId } = render(<SettingsPanel />);

    const evInput = getByTestId('param-input-ev') as HTMLInputElement;
    expect(evInput).not.toBeNull();

    // Direct input: type valid value within bounds
    fireEvent.focus(evInput);
    fireEvent.change(evInput, { target: { value: '1.5' } });
    fireEvent.keyDown(evInput, { key: 'Enter', code: 'Enter' });
    fireEvent.blur(evInput);

    const state1 = layerStore.getState();
    expect((state1.layers[1].params as any).ev).toBe(1.5);

    // Direct input: type out-of-range value (above max)
    const paramDef = effectRegistry['exposure'].paramSchema.find((p) => p.key === 'ev') as any;
    fireEvent.focus(evInput);
    fireEvent.change(evInput, { target: { value: '999.0' } });
    fireEvent.blur(evInput);

    const state2 = layerStore.getState();
    expect((state2.layers[1].params as any).ev).toBe(paramDef.max);

    // Direct input: type below min
    fireEvent.focus(evInput);
    fireEvent.change(evInput, { target: { value: '-999.0' } });
    fireEvent.blur(evInput);

    const state3 = layerStore.getState();
    expect((state3.layers[1].params as any).ev).toBe(paramDef.min);
  });

  it('adjusts slider values via trackpad wheel gesture (Task 4)', () => {
    layerStore.addEffectLayer('exposure');
    const initialEv = (layerStore.getState().layers[1].params as any).ev;

    const { getByTestId } = render(<SettingsPanel />);
    const evInput = getByTestId('param-input-ev');
    const controlGroup = evInput.closest('.settings-control-group')!;
    expect(controlGroup).not.toBeNull();

    // Wheel event with deltaY < 0 (scrolling up / increasing value)
    fireEvent.wheel(controlGroup, { deltaY: -100, deltaX: 0 });

    const updatedEv = (layerStore.getState().layers[1].params as any).ev;
    expect(updatedEv).toBeGreaterThan(initialEv);
  });

  it('renders interactive 2D coordinate pad for vignette center (Task 2)', () => {
    layerStore.addEffectLayer('vignette');
    const { getByTestId, container } = render(<SettingsPanel />);

    const pad = getByTestId('vignette-coordinate-pad');
    expect(pad).not.toBeNull();

    // Verify initial center values in params
    const initialParams = layerStore.getState().layers[1].params as any;
    expect(initialParams.centerX).toBe(0.5);
    expect(initialParams.centerY).toBe(0.5);

    // Verify badge displays default (0.50, 0.50)
    const badge = container.querySelector('.settings-value-badge');
    expect(badge?.textContent).toBe('(0.50, 0.50)');
  });

  it('records exactly one undo transaction per vignette 2D coordinate pad drag', () => {
    layerStore.addEffectLayer('vignette');
    const { getByTestId } = render(<SettingsPanel />);

    const pad = getByTestId('vignette-coordinate-pad');
    pad.getBoundingClientRect = () => ({
      left: 100,
      top: 100,
      width: 200,
      height: 200,
      right: 300,
      bottom: 300,
      x: 100,
      y: 100,
      toJSON: () => {},
    });

    const pastBefore = (layerStore as any).history.pastLength;

    // Pointer down begins transaction
    fireEvent.pointerDown(pad, { clientX: 200, clientY: 200, pointerId: 1 });
    // Pointer move continues transaction
    fireEvent.pointerMove(pad, { clientX: 250, clientY: 150, pointerId: 1 });
    // Pointer up commits transaction
    fireEvent.pointerUp(pad, { pointerId: 1 });

    const pastAfter = (layerStore as any).history.pastLength;
    expect(pastAfter).toBe(pastBefore + 1);

    const updatedParams = layerStore.getState().layers[1].params as any;
    expect(updatedParams.centerX).toBe(0.75);
    expect(updatedParams.centerY).toBe(0.75);

    // Single undo reverts back to initial 0.5, 0.5
    layerStore.undo();
    const revertedParams = layerStore.getState().layers[1].params as any;
    expect(revertedParams.centerX).toBe(0.5);
    expect(revertedParams.centerY).toBe(0.5);
  });

  it('renders interactive Curves spline editor with channel switching and control points (Task 10: Curves)', () => {
    layerStore.addEffectLayer('curves');
    const { getByTestId } = render(<SettingsPanel />);

    const editor = getByTestId('curves-editor');
    expect(editor).not.toBeNull();

    // Verify channel tabs
    const redBtn = getByTestId('curves-channel-red');
    expect(redBtn).not.toBeNull();
    fireEvent.click(redBtn);

    // Verify SVG and initial endpoints (x=0, x=1)
    const svg = getByTestId('curves-svg');
    expect(svg).not.toBeNull();
    const p0 = getByTestId('curve-point-red-0');
    const p1 = getByTestId('curve-point-red-1');
    expect(p0).not.toBeNull();
    expect(p1).not.toBeNull();

    // Reset channel button
    const resetBtn = getByTestId('curves-reset-channel');
    expect(resetBtn).not.toBeNull();
    fireEvent.click(resetBtn);

    const curvesParams = layerStore.getState().layers[1].params as any;
    expect(curvesParams.red).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
  });
});

