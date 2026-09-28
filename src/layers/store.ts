/**
 * Sentry Central Layer Store (Phase 2)
 *
 * Coordinates LayerStackState, LayerHistoryManager, and triggers canvas markDirty()
 * outside the React render loop. React components subscribe via useSyncExternalStore.
 */

import { useSyncExternalStore } from 'react';
import {
  LayerStackState,
  createInitialStack,
  BlendMode,
  BlendSpace,
  Layer,
  LayerParams,
} from './types';
import {
  addLayer,
  removeLayer,
  duplicateLayer,
  moveLayer,
  setVisible,
  setOpacity,
  setBlendMode,
  updateParams,
  setActiveLayer,
  setBlendSpace,
  generateId,
} from './ops';
import { LayerHistoryManager } from './history';
import { getEffect } from '../effects/registry';

export class LayerStore {
  private history: LayerHistoryManager;
  private listeners: Set<() => void> = new Set();
  private dirtyCallbacks: Set<() => void> = new Set();

  constructor(initialState: LayerStackState = createInitialStack()) {
    this.history = new LayerHistoryManager(initialState);
  }

  /**
   * Returns the current immutable LayerStackState.
   */
  getState(): LayerStackState {
    return this.history.current;
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  /**
   * Subscribes a React component to state updates.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Registers a dirty-flag render callback called directly on state change.
   */
  onDirty(callback: () => void): () => void {
    this.dirtyCallbacks.add(callback);
    return () => {
      this.dirtyCallbacks.delete(callback);
    };
  }

  private notify(scheduleRender = true): void {
    for (const listener of this.listeners) {
      listener();
    }
    if (scheduleRender) {
      for (const cb of this.dirtyCallbacks) {
        cb();
      }
    }
  }

  /**
   * Adds an effect layer to the stack.
   */
  addEffectLayer(effectId: 'exposure' | 'solid_color'): void {
    const effectDef = getEffect(effectId);
    if (!effectDef) return;

    const count = this.history.current.layers.filter((l) => l.effectId === effectId).length + 1;
    const newLayer: Layer = {
      id: generateId(),
      type: 'effect',
      effectId,
      name: `${effectDef.label} ${count}`,
      visible: true,
      opacity: 1.0,
      blendMode: effectId === 'solid_color' ? 'Multiply' : 'Normal',
      params: effectDef.defaultParams,
      seed: Math.floor(Math.random() * 100000),
      mask: null,
    };

    const next = addLayer(this.history.current, newLayer);
    this.history.push(next);
    this.notify();
  }

  removeLayer(id: string): void {
    const next = removeLayer(this.history.current, id);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  duplicateLayer(id: string): void {
    const next = duplicateLayer(this.history.current, id);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  moveLayer(id: string, targetIndex: number): void {
    const next = moveLayer(this.history.current, id, targetIndex);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  setVisible(id: string, visible: boolean): void {
    const next = setVisible(this.history.current, id, visible);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  setOpacity(id: string, opacity: number): void {
    const next = setOpacity(this.history.current, id, opacity);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  setBlendMode(id: string, blendMode: BlendMode): void {
    const next = setBlendMode(this.history.current, id, blendMode);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  updateParams<P extends LayerParams>(id: string, params: P): void {
    const next = updateParams(this.history.current, id, params);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  setActiveLayer(id: string | null): void {
    const next = setActiveLayer(this.history.current, id);
    if (next !== this.history.current) {
      this.history.push(next);
      // Changing selection does NOT need GL re-render
      this.notify(false);
    }
  }

  setBlendSpace(blendSpace: BlendSpace): void {
    const next = setBlendSpace(this.history.current, blendSpace);
    if (next !== this.history.current) {
      this.history.push(next);
      this.notify();
    }
  }

  // Transaction support for slider drags
  beginTransaction(): void {
    this.history.beginTransaction();
  }

  commit(): void {
    this.history.commit();
    this.notify(false);
  }

  undo(): void {
    const prev = this.history.undo();
    if (prev) {
      this.notify();
    }
  }

  redo(): void {
    const next = this.history.redo();
    if (next) {
      this.notify();
    }
  }

  reset(initialState: LayerStackState): void {
    this.history.reset(initialState);
    this.notify();
  }
}

export const layerStore = new LayerStore();

/**
 * React Hook for subscribing to LayerStore state.
 */
export function useLayerStore<T = LayerStackState>(
  selector: (state: LayerStackState) => T = (s) => s as unknown as T
): T {
  return useSyncExternalStore(
    (callback) => layerStore.subscribe(callback),
    () => selector(layerStore.getState())
  );
}
