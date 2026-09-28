import { describe, it, expect, beforeEach } from 'vitest';
import { LineHandleDragController } from '../lineHandleDrag';
import { layerStore } from '../../layers/store';
import { createInitialStack, LineSegment, LightStreakParams } from '../../layers/types';

describe('LineHandleDragController Transaction Coalescing & Cancellation', () => {
  let controller: LineHandleDragController;
  let layerId: string;
  const initialLine: LineSegment = { x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.7 };

  beforeEach(() => {
    // Reset store with an initial exposure layer and a light streak layer
    const initialStack = createInitialStack();
    layerStore.reset(initialStack);
    layerStore.addEffectLayer('light_streak');
    const state = layerStore.getState();
    const streakLayer = state.layers.find((l) => l.effectId === 'light_streak')!;
    layerId = streakLayer.id;
    layerStore.updateParams(layerId, {
      ...streakLayer.params,
      line: { ...initialLine },
    });
    controller = new LineHandleDragController();
  });

  it('coalesces intermediate drag updates into exactly ONE undo step on pointerup', () => {
    controller.start('p1');
    expect(controller.isDragging).toBe(true);
    expect(controller.currentHandle).toBe('p1');

    // Simulate 3 pointermove steps
    controller.move(0.25, 0.35, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);
    controller.move(0.30, 0.40, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);
    controller.move(0.35, 0.45, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);

    const ended = controller.onPointerUp();
    expect(ended).toBe(true);
    expect(controller.isDragging).toBe(false);

    // Current position should be final move
    const currentParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(currentParams.line.x1).toBe(0.35);
    expect(currentParams.line.y1).toBe(0.45);

    // Exactly one undo step should revert back to initialLine
    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(revertedParams.line.x1).toBe(initialLine.x1);
    expect(revertedParams.line.y1).toBe(initialLine.y1);

    // Redo restores final drag position
    layerStore.redo();
    const redoneParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(redoneParams.line.x1).toBe(0.35);
    expect(redoneParams.line.y1).toBe(0.45);
  });

  it('commits transaction and clears active handle on pointercancel', () => {
    controller.start('p2');
    expect(controller.isDragging).toBe(true);

    controller.move(0.9, 0.95, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);

    const ended = controller.onPointerCancel();
    expect(ended).toBe(true);
    expect(controller.isDragging).toBe(false);
    expect(controller.currentHandle).toBeNull();

    // Verify transaction committed into history
    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(revertedParams.line.x2).toBe(initialLine.x2);
    expect(revertedParams.line.y2).toBe(initialLine.y2);
  });

  it('commits transaction and clears active handle on lostpointercapture', () => {
    controller.start('p1');
    controller.move(0.1, 0.15, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);

    const ended = controller.onLostPointerCapture();
    expect(ended).toBe(true);
    expect(controller.isDragging).toBe(false);

    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(revertedParams.line.x1).toBe(initialLine.x1);
  });

  it('commits transaction and clears active handle on window blur', () => {
    controller.start('p2');
    controller.move(0.75, 0.65, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);

    const ended = controller.onWindowBlur();
    expect(ended).toBe(true);
    expect(controller.isDragging).toBe(false);

    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(revertedParams.line.x2).toBe(initialLine.x2);
  });

  it('commits transaction and clears active handle on component unmount', () => {
    controller.start('p1');
    controller.move(0.05, 0.05, layerId, layerStore.getState().layers.find((l) => l.id === layerId)!.params, initialLine);

    const ended = controller.onComponentUnmount();
    expect(ended).toBe(true);
    expect(controller.isDragging).toBe(false);

    expect(layerStore.canUndo).toBe(true);
    layerStore.undo();
    const revertedParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as LightStreakParams;
    expect(revertedParams.line.x1).toBe(initialLine.x1);
  });

  it('is a safe no-op when termination events are called outside of an active drag', () => {
    expect(controller.isDragging).toBe(false);
    expect(controller.onPointerUp()).toBe(false);
    expect(controller.onPointerCancel()).toBe(false);
    expect(controller.onLostPointerCapture()).toBe(false);
    expect(controller.onWindowBlur()).toBe(false);
    expect(controller.onComponentUnmount()).toBe(false);
  });
});
