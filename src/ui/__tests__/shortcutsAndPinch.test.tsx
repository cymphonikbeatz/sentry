import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render } from '@testing-library/react';
import { Canvas } from '../Canvas';
import { layerStore } from '../../layers/store';

describe('Task 0c & 0d: Keyboard Shortcuts Cmd/Ctrl+1-9 & Trackpad Pinch Zoom', () => {
  beforeEach(() => {
    layerStore.newProject();
  });

  it('toggles layer visibility by position with Cmd+1 through Cmd+9', () => {
    // Add two effect layers so stack has 3 layers:
    // layers[0]: Background
    // layers[1]: exposure
    // layers[2]: solid_color (topmost, position 1)
    layerStore.addEffectLayer('exposure');
    layerStore.addEffectLayer('solid_color');

    render(
      <Canvas
        openFileDialogTrigger={0}
        onImageDimensionsChange={vi.fn()}
        onZoomChange={vi.fn()}
      />
    );

    const initialLayers = layerStore.getState().layers;
    expect(initialLayers.length).toBe(3);
    const topLayer = initialLayers[2]; // solid_color (position 1)
    const midLayer = initialLayers[1]; // exposure (position 2)
    const bgLayer = initialLayers[0];  // background (position 3)

    expect(topLayer.visible).toBe(true);
    expect(midLayer.visible).toBe(true);
    expect(bgLayer.visible).toBe(true);

    // Press Cmd+1 (should toggle topLayer, position 1)
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: '1',
        code: 'Digit1',
        metaKey: true,
        bubbles: true,
      })
    );

    let state = layerStore.getState();
    expect(state.layers.find((l) => l.id === topLayer.id)?.visible).toBe(false);
    expect(state.layers.find((l) => l.id === midLayer.id)?.visible).toBe(true);
    expect(state.layers.find((l) => l.id === bgLayer.id)?.visible).toBe(true);

    // Press Cmd+1 again (should restore topLayer to visible)
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: '1',
        code: 'Digit1',
        metaKey: true,
        bubbles: true,
      })
    );

    state = layerStore.getState();
    expect(state.layers.find((l) => l.id === topLayer.id)?.visible).toBe(true);

    // Press Cmd+2 (should toggle midLayer, position 2)
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: '2',
        code: 'Digit2',
        metaKey: true,
        bubbles: true,
      })
    );

    state = layerStore.getState();
    expect(state.layers.find((l) => l.id === midLayer.id)?.visible).toBe(false);

    // Press Ctrl+2 on Windows (ctrlKey) should toggle it back
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: '2',
        code: 'Digit2',
        ctrlKey: true,
        bubbles: true,
      })
    );

    state = layerStore.getState();
    expect(state.layers.find((l) => l.id === midLayer.id)?.visible).toBe(true);
  });

  it('does NOT hijack Cmd+1..9 while the user is typing in an input or textarea', () => {
    layerStore.addEffectLayer('exposure');
    const stateBefore = layerStore.getState();
    const topLayer = stateBefore.layers[stateBefore.layers.length - 1];
    expect(topLayer.visible).toBe(true);

    const { container } = render(
      <div>
        <input data-testid="test-input" type="text" />
        <Canvas
          openFileDialogTrigger={0}
          onImageDimensionsChange={vi.fn()}
          onZoomChange={vi.fn()}
        />
      </div>
    );

    const input = container.querySelector('input')!;
    input.focus();

    // Dispatch Cmd+1 targeted directly at the input element
    const event = new KeyboardEvent('keydown', {
      key: '1',
      code: 'Digit1',
      metaKey: true,
      bubbles: true,
    });
    input.dispatchEvent(event);

    // Assert that layer visibility was NOT changed
    const stateAfter = layerStore.getState();
    expect(stateAfter.layers.find((l) => l.id === topLayer.id)?.visible).toBe(true);
  });

  it('handles trackpad pinch zoom on macOS and Windows via wheel event with ctrlKey', () => {
    const onZoomChange = vi.fn();
    const { container } = render(
      <Canvas
        openFileDialogTrigger={0}
        onImageDimensionsChange={vi.fn()}
        onZoomChange={onZoomChange}
      />
    );

    const canvasArea = container.querySelector('.canvas-area')!;
    expect(canvasArea).not.toBeNull();

    // Trackpad pinch-out (zooming in) on macOS/Windows sends wheel event with ctrlKey = true and deltaY < 0
    const wheelEvent = new WheelEvent('wheel', {
      deltaY: -20,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(wheelEvent, 'ctrlKey', { value: true });
    canvasArea.dispatchEvent(wheelEvent);

    // Verify zoom changed and onZoomChange was invoked with increased zoom
    expect(onZoomChange).toHaveBeenCalled();
    const lastCall = onZoomChange.mock.calls[onZoomChange.mock.calls.length - 1];
    expect(lastCall[0]).toBeGreaterThan(100); // Zoomed in > 100%
  });

  it('handles trackpad two-finger canvas panning and prevents browser window scroll', () => {
    const canvasRef = { current: null as any };
    const { container } = render(
      <Canvas
        ref={canvasRef}
        openFileDialogTrigger={0}
        onImageDimensionsChange={vi.fn()}
        onZoomChange={vi.fn()}
      />
    );

    const canvasArea = container.querySelector('.canvas-area')!;
    expect(canvasArea).not.toBeNull();

    // Two-finger trackpad scroll has ctrlKey = false and metaKey = false
    const wheelEvent = new WheelEvent('wheel', {
      deltaX: 25,
      deltaY: 40,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(wheelEvent, 'ctrlKey', { value: false });
    Object.defineProperty(wheelEvent, 'metaKey', { value: false });

    const defaultPrevented = !canvasArea.dispatchEvent(wheelEvent);
    expect(defaultPrevented).toBe(true); // Must call e.preventDefault() to stop page scroll

    const pan = canvasRef.current.getPan();
    expect(pan.x).toBe(-25);
    expect(pan.y).toBe(-40);

    // Calling zoomFit resets pan
    canvasRef.current.zoomFit();
    const resetPan = canvasRef.current.getPan();
    expect(resetPan.x).toBe(0);
    expect(resetPan.y).toBe(0);
  });
});
