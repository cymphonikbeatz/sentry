import { describe, it, expect, beforeEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { TransformOverlay } from '../TransformOverlay';
import { layerStore } from '../../layers/store';
import { ImageLayerParams } from '../../layers/types';
import { saveSnapSettings, DEFAULT_SNAP_CONFIG } from '../../layers/transformSnap';

describe('TransformOverlay Discrete Snapping Integration Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    layerStore.newProject();
  });

  const setupOverlay = (initialParams: Partial<ImageLayerParams> = {}) => {
    const layer = layerStore.addImageLayer({
      name: 'Snap Test Layer',
      offsetX: 0.0,
      offsetY: 0.0,
      scale: 1.0,
      rotation: 0,
      ...initialParams,
    });

    const utils = render(
      <TransformOverlay
        layer={layer}
        bounds={{
          containerWidth: 800,
          containerHeight: 600,
          imageWidth: 800,
          imageHeight: 600,
          zoom: 1.0,
          panX: 0,
          panY: 0,
        }}
        canvasWidth={800}
        canvasHeight={600}
      />
    );

    return { layer, ...utils };
  };

  it('renders snap toggle button in options bar with continuous state by default', () => {
    const { container } = setupOverlay();
    const toggleBtn = container.querySelector('[data-testid="transform-snap-toggle"]') as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn.title).toContain('Currently OFF (Continuous)');
    expect(toggleBtn.classList.contains('active')).toBe(false);
  });

  it('toggles discrete snap on click, updating title, visual state, and persisting to localStorage', () => {
    const { container } = setupOverlay();
    const toggleBtn = container.querySelector('[data-testid="transform-snap-toggle"]') as HTMLButtonElement;

    fireEvent.click(toggleBtn);
    expect(toggleBtn.classList.contains('active')).toBe(true);
    expect(toggleBtn.title).toContain('Currently ON (Discrete)');
    expect(localStorage.getItem('sentry_transform_snap_enabled')).toBe('true');

    // Click again to turn off
    fireEvent.click(toggleBtn);
    expect(toggleBtn.classList.contains('active')).toBe(false);
    expect(toggleBtn.title).toContain('Currently OFF (Continuous)');
    expect(localStorage.getItem('sentry_transform_snap_enabled')).toBe('false');
  });

  it('toggles snap via keyboard shortcut (Cmd/Ctrl + Shift + T) and ignores when text input is focused', () => {
    const { container } = setupOverlay();
    const toggleBtn = container.querySelector('[data-testid="transform-snap-toggle"]') as HTMLButtonElement;
    expect(toggleBtn.classList.contains('active')).toBe(false);

    // 1. Should ignore when a text input is focused
    const textInput = document.createElement('input');
    textInput.type = 'text';
    document.body.appendChild(textInput);
    textInput.focus();

    act(() => {
      textInput.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 't',
          shiftKey: true,
          metaKey: true,
          ctrlKey: true,
          bubbles: true,
        })
      );
    });

    expect(toggleBtn.classList.contains('active')).toBe(false);
    document.body.removeChild(textInput);

    // 2. Normal shortcut dispatch on window toggles snap
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 't',
          shiftKey: true,
          metaKey: true,
          ctrlKey: true,
          bubbles: true,
        })
      );
    });

    expect(toggleBtn.classList.contains('active')).toBe(true);
    expect(localStorage.getItem('sentry_transform_snap_enabled')).toBe('true');
  });

  it('opens popover to configure rotation, grid, and scale increments, and reset defaults', () => {
    const { container } = setupOverlay();
    const chevronBtn = container.querySelector('[data-testid="transform-snap-popover-toggle"]') as HTMLButtonElement;
    expect(chevronBtn).not.toBeNull();

    // Open popover
    fireEvent.click(chevronBtn);
    const popover = container.querySelector('[data-testid="transform-snap-popover"]');
    expect(popover).not.toBeNull();

    const rotInput = container.querySelector('[data-testid="transform-snap-rotation-step"]') as HTMLInputElement;
    const gridInput = container.querySelector('[data-testid="transform-snap-grid-size"]') as HTMLInputElement;
    const scaleInput = container.querySelector('[data-testid="transform-snap-scale-step"]') as HTMLInputElement;

    expect(rotInput.value).toBe('15');
    expect(gridInput.value).toBe('10');
    expect(scaleInput.value).toBe('5');

    // Change rotation step to 30
    fireEvent.change(rotInput, { target: { value: '30' } });
    expect(rotInput.value).toBe('30');

    // Reset defaults
    const resetBtn = container.querySelector('[data-testid="transform-snap-reset"]') as HTMLButtonElement;
    fireEvent.click(resetBtn);
    expect(rotInput.value).toBe('15');
    expect(gridInput.value).toBe('10');
    expect(scaleInput.value).toBe('5');
  });

  it('snaps move to grid in source-image pixels when snap is enabled, showing SNAP badge in HUD', () => {
    saveSnapSettings(true, { rotationStep: 15, gridSize: 10, scaleStep: 5 });
    const { container, layer } = setupOverlay();

    const bbox = container.querySelector('[data-testid="transform-bounding-box"]')!;
    fireEvent.pointerDown(bbox, { clientX: 400, clientY: 300, pointerId: 1 });

    // Drag move by 14 screen px (at 1x zoom on 800x600 image)
    // 400 + 14 = 414px raw center. Grid is 10px -> snaps to 410px (+10px from 400px center)
    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 414, clientY: 300, pointerId: 1 })
    );

    const hudBadge = container.querySelector('[data-testid="transform-snap-badge"]');
    expect(hudBadge).not.toBeNull();
    expect(hudBadge?.textContent).toBe('SNAP');

    const params = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    // Expected offsetX: (410 / 800) - 0.5 = 0.0125
    expect(params.offsetX).toBe(0.0125);

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
  });

  it('temporarily inverts move snap when Alt/Option is held', () => {
    // Snap enabled: Alt makes it continuous
    saveSnapSettings(true, { rotationStep: 15, gridSize: 10, scaleStep: 5 });
    const { container, layer } = setupOverlay();

    const bbox = container.querySelector('[data-testid="transform-bounding-box"]')!;
    fireEvent.pointerDown(bbox, { clientX: 400, clientY: 300, pointerId: 1, altKey: true });

    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 414, clientY: 300, pointerId: 1, altKey: true })
    );

    // Inverted to continuous: HUD SNAP badge should not be displayed
    const hudBadge = container.querySelector('[data-testid="transform-snap-badge"]');
    expect(hudBadge).toBeNull();

    const params = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    // Raw offset: 14 / 800 = 0.0175 (not snapped to 0.0125)
    expect(params.offsetX).toBe(0.0175);

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
  });

  it('Shift snaps rotation to 15 degrees even when snap toggle is off', () => {
    saveSnapSettings(false, DEFAULT_SNAP_CONFIG);
    const { container, layer } = setupOverlay();

    const rotSE = container.querySelector('[data-testid="transform-rot-se"]')!;
    fireEvent.pointerDown(rotSE, { clientX: 520, clientY: 420, pointerId: 1, shiftKey: true });

    // Drag rotate with Shift held
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 510, clientY: 460, pointerId: 1, shiftKey: true })
      );
    });

    const hudBadge = container.querySelector('[data-testid="transform-snap-badge"]');
    expect(hudBadge).not.toBeNull();

    const params = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    expect(params.rotation! % 15).toBe(0);

    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    });
  });

  it('snaps scale uniformly when maintainAspectRatio is true', () => {
    saveSnapSettings(true, { rotationStep: 15, gridSize: 10, scaleStep: 5 });
    const { container, layer } = setupOverlay({ maintainAspectRatio: true, scale: 1.0 });

    const handleSE = container.querySelector('[data-testid="transform-handle-se"]')!;
    fireEvent.pointerDown(handleSE, { clientX: 500, clientY: 400, pointerId: 1 });

    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 520, clientY: 415, pointerId: 1 })
    );

    const params = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    // Step is 5% (0.05). Target scale must be an exact multiple of 0.05
    const steps = Math.round(params.scale! / 0.05);
    expect(Math.abs(params.scale! - steps * 0.05)).toBeLessThan(0.0001);

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
  });

  it('snaps scale independently per-axis when maintainAspectRatio is false', () => {
    saveSnapSettings(true, { rotationStep: 15, gridSize: 10, scaleStep: 5 });
    const { container, layer } = setupOverlay({ maintainAspectRatio: false, scale: 1.0 });

    const handleE = container.querySelector('[data-testid="transform-handle-e"]')!;
    fireEvent.pointerDown(handleE, { clientX: 500, clientY: 300, pointerId: 1 });

    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 520, clientY: 300, pointerId: 1 })
    );

    const params = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    const steps = Math.round(params.scale! / 0.05);
    expect(Math.abs(params.scale! - steps * 0.05)).toBeLessThan(0.0001);

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
  });

  it('records exactly ONE undo step per drag and does not record undo steps for toggling snap', () => {
    saveSnapSettings(true, { rotationStep: 15, gridSize: 10, scaleStep: 5 });
    const { container, layer } = setupOverlay();

    const initialCanUndo = layerStore.canUndo;

    // Toggling snap should not create an undo history entry
    const toggleBtn = container.querySelector('[data-testid="transform-snap-toggle"]') as HTMLButtonElement;
    fireEvent.click(toggleBtn);
    expect(layerStore.canUndo).toBe(initialCanUndo);
    fireEvent.click(toggleBtn);
    expect(layerStore.canUndo).toBe(initialCanUndo);

    // Perform a move drag with snap active
    const bbox = container.querySelector('[data-testid="transform-bounding-box"]')!;
    fireEvent.pointerDown(bbox, { clientX: 400, clientY: 300, pointerId: 1 });
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 414, clientY: 300, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 420, clientY: 300, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));

    // Verify exactly one undo step was created
    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layer.id)
      ?.params as ImageLayerParams;
    expect(revertedParams.offsetX).toBe(0.0);
    expect(revertedParams.offsetY).toBe(0.0);
  });

  it('displays X and Y coordinates in px along with W, H, and S in the transform HUD during move', () => {
    const { container } = setupOverlay();
    const bbox = container.querySelector('[data-testid="transform-bounding-box"]')!;
    fireEvent.pointerDown(bbox, { clientX: 400, clientY: 300, pointerId: 1 });
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 414, clientY: 300, pointerId: 1 }));

    const hud = container.querySelector('[data-testid="transform-hud"]');
    expect(hud).not.toBeNull();
    expect(hud?.textContent).toContain('X:');
    expect(hud?.textContent).toContain('Y:');
    expect(hud?.textContent).toContain('W:');
    expect(hud?.textContent).toContain('H:');
    expect(hud?.textContent).toContain('px');
    expect(hud?.textContent).toContain('%');

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
  });
});
