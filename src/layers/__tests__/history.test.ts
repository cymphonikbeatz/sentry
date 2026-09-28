import { describe, it, expect } from 'vitest';
import { LayerHistoryManager, MAX_HISTORY_STEPS } from '../history';
import { createInitialStack, Layer } from '../types';
import { addLayer, setOpacity } from '../ops';

describe('LayerHistoryManager (Undo/Redo, Bounds, Transactions)', () => {
  it('manages basic undo and redo stack transitions', () => {
    const s0 = createInitialStack();
    const history = new LayerHistoryManager(s0);

    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);

    const layer: Layer = {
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

    const s1 = addLayer(s0, layer);
    history.push(s1);

    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);

    const s2 = setOpacity(s1, 'l1', 0.5);
    history.push(s2);

    expect(history.pastLength).toBe(2);

    // Undo step 1
    const undo1 = history.undo();
    expect(undo1).toBe(s1);
    expect(history.current.layers[1].opacity).toBe(1.0);
    expect(history.canRedo).toBe(true);

    // Undo step 2
    const undo2 = history.undo();
    expect(undo2).toBe(s0);
    expect(history.canUndo).toBe(false);

    // Redo step 1
    const redo1 = history.redo();
    expect(redo1).toBe(s1);

    // Redo step 2
    const redo2 = history.redo();
    expect(redo2).toBe(s2);
    expect(history.canRedo).toBe(false);
  });

  it('invalidates redo stack when a new edit is pushed after an undo', () => {
    const s0 = createInitialStack();
    const history = new LayerHistoryManager(s0);

    const l1: Layer = {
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
    const s1 = addLayer(s0, l1);
    history.push(s1);

    const s2 = setOpacity(s1, 'l1', 0.5);
    history.push(s2);

    // Undo once back to s1
    history.undo();
    expect(history.canRedo).toBe(true);

    // New edit branched from s1
    const sBranch = setOpacity(s1, 'l1', 0.2);
    history.push(sBranch);

    // Redo must now be invalidated
    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBeNull();
  });

  it('strictly bounds past history to MAX_HISTORY_STEPS (50)', () => {
    let current = createInitialStack();
    const history = new LayerHistoryManager(current);

    // Push 75 edits
    for (let i = 1; i <= 75; i++) {
      const l: Layer = {
        id: `layer-${i}`,
        type: 'effect',
        name: `Layer ${i}`,
        visible: true,
        opacity: 1,
        blendMode: 'Normal',
        params: { kind: 'exposure', ev: i * 0.1 },
        seed: i,
        mask: null,
      };
      current = addLayer(current, l);
      history.push(current);
    }

    expect(history.pastLength).toBe(MAX_HISTORY_STEPS);
    expect(history.canUndo).toBe(true);

    // Can only undo 50 times
    let undoCount = 0;
    while (history.undo() !== null) {
      undoCount++;
    }
    expect(undoCount).toBe(MAX_HISTORY_STEPS);
    expect(history.canUndo).toBe(false);
  });

  it('coalesces slider drag updates into exactly ONE undo step via beginTransaction/commit', () => {
    const s0 = createInitialStack();
    const l1: Layer = {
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
    const s1 = addLayer(s0, l1);
    const history = new LayerHistoryManager(s1);

    // User starts dragging opacity slider
    history.beginTransaction();

    // Intermediate slider drag events (e.g. 50 events during continuous pointer move)
    let state = s1;
    for (let op = 99; op >= 50; op--) {
      state = setOpacity(state, 'l1', op / 100);
      history.push(state);
    }

    // Still in transaction: past history must not have grown
    expect(history.pastLength).toBe(0);
    expect(history.current.layers[1].opacity).toBe(0.5);

    // User releases mouse/finger
    history.commit();

    // Exactly 1 past step recorded
    expect(history.pastLength).toBe(1);
    expect(history.canUndo).toBe(true);

    // One undo restores the pre-drag state
    const restored = history.undo();
    expect(restored).toBe(s1);
    expect(restored?.layers[1].opacity).toBe(1.0);
    expect(history.canUndo).toBe(false);
  });
});
