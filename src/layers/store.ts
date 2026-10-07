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
  LayerMask,
} from './types';

export interface MaskBrushSettings {
  size: number;
  hardness: number;
  flow: number;
  mode: 'reveal' | 'hide';
}
import {
  addLayer,
  removeLayer,
  duplicateLayer,
  moveLayer,
  moveLayers,
  setVisible,
  setOpacity,
  setBlendMode,
  updateParams,
  setActiveLayer,
  selectLayer,
  setBlendSpace,
  generateId,
  replaceNonBackgroundLayers,
  renameLayer,
  setLayerMask,
  removeLayerMask,
  toggleLayerMaskEnabled,
  toggleLayerMaskInverted,
  setLayerMaskDensity,
  setLayerMaskFeather,
  toggleLayerMaskIsolated,
  toggleLayerMaskLinked,
  applyLayerMask,
} from './ops';
import { LayerHistoryManager } from './history';
import { getEffect } from '../effects/registry';
import { StackPreset, PresetLayer } from '../presets';

export class LayerStore {
  private history: LayerHistoryManager;
  private listeners: Set<() => void> = new Set();
  private dirtyCallbacks: Set<() => void> = new Set();
  private priorVisibilityMap: Map<string, boolean> | null = null;
  private _hasUnsavedChanges: boolean = false;

  constructor(initialState: LayerStackState = createInitialStack()) {
    this.history = new LayerHistoryManager(initialState);
  }

  /**
   * Indicates whether destructive layer changes have been made since last Open/New/Save.
   * Selection, layout, and view changes do NOT set this flag.
   */
  get hasUnsavedChanges(): boolean {
    return this._hasUnsavedChanges;
  }

  setHasUnsavedChanges(val: boolean): void {
    this._hasUnsavedChanges = val;
  }

  clearUnsavedChanges(): void {
    this._hasUnsavedChanges = false;
  }

  /**
   * Pushes a layer state change to undo history, sets hasUnsavedChanges flag, and notifies listeners.
   */
  private pushLayerChange(next: LayerStackState, scheduleRender = true): void {
    this.history.push(next);
    this._hasUnsavedChanges = true;
    this.notify(scheduleRender);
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

  get pastLength(): number {
    return this.history.pastLength;
  }

  get futureLength(): number {
    return this.history.futureLength;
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
  addEffectLayer(effectId: string): Layer | undefined {
    const effectDef = getEffect(effectId);
    if (!effectDef) return undefined;

    const count = this.history.current.layers.filter((l) => l.effectId === effectId).length + 1;
    const defaultBlend: BlendMode = 'Normal';
    const defaultOpacity = 1.0;

    const newLayer: Layer = {
      id: generateId(),
      type: effectId === 'image_layer' ? 'image_layer' : 'effect',
      effectId,
      name: `${effectDef.label} ${count}`,
      visible: true,
      opacity: defaultOpacity,
      blendMode: defaultBlend,
      params: effectDef.defaultParams,
      seed: Math.floor(Math.random() * 100000),
      mask: null,
    };

    const next = addLayer(this.history.current, newLayer);
    this.pushLayerChange(next);
    return newLayer;
  }

  /**
   * Adds a secondary Image Layer (default blend Normal, opacity 1.0).
   */
  addImageLayer(
    optionsOrName?:
      | string
      | {
          name?: string;
          imageAssetId?: string;
          scale?: number;
          scaleX?: number;
          scaleY?: number;
          maintainAspectRatio?: boolean;
          fit?: 'none' | 'contain' | 'cover';
          blendMode?: BlendMode;
          opacity?: number;
          offsetX?: number;
          offsetY?: number;
          rotation?: number;
          flipH?: boolean;
          flipV?: boolean;
        },
    imageAssetId?: string
  ): Layer {
    const count = this.history.current.layers.filter((l) => l.type === 'image_layer').length + 1;
    const isOpts = typeof optionsOrName === 'object' && optionsOrName !== null;
    const opts = isOpts ? optionsOrName : undefined;
    const name = opts ? opts.name : typeof optionsOrName === 'string' ? optionsOrName : undefined;
    const assetId = opts ? opts.imageAssetId : imageAssetId;
    const scale = typeof opts?.scale === 'number' ? opts.scale : 1.0;
    const scaleX = typeof opts?.scaleX === 'number' ? opts.scaleX : 1.0;
    const scaleY = typeof opts?.scaleY === 'number' ? opts.scaleY : 1.0;
    const maintainAspectRatio = opts?.maintainAspectRatio ?? true;
    const fit = opts?.fit ?? 'none';
    const blendMode = opts?.blendMode ?? 'Normal';
    const opacity = typeof opts?.opacity === 'number' ? opts.opacity : 1.0;
    const offsetX = typeof opts?.offsetX === 'number' ? opts.offsetX : 0.0;
    const offsetY = typeof opts?.offsetY === 'number' ? opts.offsetY : 0.0;
    const rotation = typeof opts?.rotation === 'number' ? opts.rotation : 0;
    const flipH = opts?.flipH ?? false;
    const flipV = opts?.flipV ?? false;

    const newLayer: Layer = {
      id: generateId(),
      type: 'image_layer',
      effectId: 'image_layer',
      name: name || `Image Layer ${count}`,
      visible: true,
      opacity,
      blendMode,
      params: {
        kind: 'image_layer',
        imageAssetId: assetId,
        scale,
        scaleX,
        scaleY,
        offsetX,
        offsetY,
        rotation,
        fit,
        flipH,
        flipV,
        maintainAspectRatio,
      },
      seed: 0,
      mask: null,
    };

    const next = addLayer(this.history.current, newLayer);
    this.pushLayerChange(next);
    return newLayer;
  }

  /**
   * Toggles base lock state for a layer (Photoshop base lock toggle parity).
   */
  toggleLayerLock(id: string): void {
    const layer = this.history.current.layers.find((l) => l.id === id);
    if (!layer) return;
    const isLocked = layer.locked ?? (layer.type === 'image');
    const nextLayers = this.history.current.layers.map((l) =>
      l.id === id ? { ...l, locked: !isLocked } : l
    );
    this.pushLayerChange({ ...this.history.current, layers: nextLayers });
  }

  /**
   * Sets the Background layer name to the opened or dropped file name.
   */
  setBackgroundName(name: string): void {
    if (!name || !name.trim()) return;
    const bgLayer = this.history.current.layers[0];
    if (!bgLayer) return;
    const nextLayers = this.history.current.layers.map((l, idx) =>
      idx === 0 ? { ...l, name: name.trim() } : l
    );
    this.pushLayerChange({ ...this.history.current, layers: nextLayers });
  }

  /**
   * Applies a preset stack in ONE undo step, replacing all non-background layers.
   */
  applyPreset(presetOrLayers: StackPreset | readonly Layer[]): void {
    const rawLayers: readonly Layer[] =
      'layers' in presetOrLayers
        ? presetOrLayers.layers.map((l: PresetLayer) => ({
            seed: l.seed ?? Math.floor(Math.random() * 1000000),
            mask: l.mask ?? null,
            ...l,
            id: generateId(),
          }))
        : presetOrLayers;
    const next = replaceNonBackgroundLayers(this.history.current, rawLayers);
    this.pushLayerChange(next);
  }

  /**
   * Reseeds a layer in ONE undo step (used for "New Grain").
   */
  reseedLayer(id: string): void {
    const layer = this.history.current.layers.find((l) => l.id === id);
    if (!layer) return;
    const newSeed = Math.floor(Math.random() * 1000000);
    const updatedParams = { ...layer.params, seed: newSeed } as any;
    const updatedLayer: Layer = {
      ...layer,
      seed: newSeed,
      params: updatedParams,
    };
    const idx = this.history.current.layers.indexOf(layer);
    const nextLayers = [
      ...this.history.current.layers.slice(0, idx),
      updatedLayer,
      ...this.history.current.layers.slice(idx + 1),
    ];
    this.pushLayerChange({ ...this.history.current, layers: nextLayers });
  }

  removeLayer(id: string): void {
    const next = removeLayer(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  duplicateLayer(id: string): void {
    const next = duplicateLayer(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  moveLayer(id: string, targetIndex: number): void {
    const next = moveLayer(this.history.current, id, targetIndex);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  moveLayers(ids: readonly string[], targetIndex: number): void {
    const next = moveLayers(this.history.current, ids, targetIndex);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  setVisible(id: string, visible: boolean): void {
    const next = setVisible(this.history.current, id, visible);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  setOpacity(id: string, opacity: number): void {
    const next = setOpacity(this.history.current, id, opacity);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  setBlendMode(id: string, blendMode: BlendMode): void {
    const next = setBlendMode(this.history.current, id, blendMode);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  updateParams<P extends LayerParams>(id: string, params: P): void {
    const next = updateParams(this.history.current, id, params);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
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

  selectLayer(id: string, mode: 'single' | 'toggle' | 'range' = 'single'): void {
    const next = selectLayer(this.history.current, id, mode);
    if (next !== this.history.current) {
      this.history.push(next);
      // Changing selection does NOT need GL re-render
      this.notify(false);
    }
  }

  setBlendSpace(blendSpace: BlendSpace): void {
    const next = setBlendSpace(this.history.current, blendSpace);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  renameLayer(id: string, name: string): void {
    const next = renameLayer(this.history.current, id, name);
    if (next !== this.history.current) {
      this.pushLayerChange(next, false); // Renaming layer is metadata; does not require GPU re-render
    }
  }

  private editingMaskLayerId: string | null = null;
  private brushSettings: MaskBrushSettings = {
    size: 80,
    hardness: 0.8,
    flow: 1.0,
    mode: 'hide',
  };

  get currentEditingMaskLayerId(): string | null {
    return this.editingMaskLayerId;
  }

  setEditingMaskLayerId(id: string | null): void {
    if (this.editingMaskLayerId !== id) {
      this.editingMaskLayerId = id;
      this.notify(false);
    }
  }

  getBrushSettings(): MaskBrushSettings {
    return this.brushSettings;
  }

  setBrushSettings(settings: Partial<MaskBrushSettings>): void {
    this.brushSettings = { ...this.brushSettings, ...settings };
    this.notify(false);
  }

  setLayerMask(id: string, mask: LayerMask): void {
    const next = setLayerMask(this.history.current, id, mask);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  removeLayerMask(id: string): void {
    const next = removeLayerMask(this.history.current, id);
    if (next !== this.history.current) {
      if (this.editingMaskLayerId === id) {
        this.editingMaskLayerId = null;
      }
      this.pushLayerChange(next);
    }
  }

  toggleLayerMaskEnabled(id: string): void {
    const next = toggleLayerMaskEnabled(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  toggleLayerMaskInverted(id: string): void {
    const next = toggleLayerMaskInverted(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  setLayerMaskDensity(id: string, density: number): void {
    const next = setLayerMaskDensity(this.history.current, id, density);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  setLayerMaskFeather(id: string, feather: number): void {
    const next = setLayerMaskFeather(this.history.current, id, feather);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  toggleLayerMaskIsolated(id: string): void {
    const next = toggleLayerMaskIsolated(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next);
    }
  }

  toggleLayerMaskLinked(id: string): void {
    const next = toggleLayerMaskLinked(this.history.current, id);
    if (next !== this.history.current) {
      this.pushLayerChange(next, false);
    }
  }

  applyLayerMask(id: string): void {
    const next = applyLayerMask(this.history.current, id);
    if (next !== this.history.current) {
      if (this.editingMaskLayerId === id) {
        this.editingMaskLayerId = null;
      }
      this.pushLayerChange(next);
    }
  }

  get isComparingOriginal(): boolean {
    return this.priorVisibilityMap !== null;
  }

  /**
   * Global toggle all effects (Priority 2 Item 11):
   * One click hides every non-background layer to compare against original,
   * clicking again restores each layer's prior visibility state.
   */
  toggleAllEffects(): void {
    const currentLayers = this.history.current.layers;
    if (currentLayers.length <= 1) return;

    if (this.priorVisibilityMap === null) {
      // Record current visibility of all non-background layers
      const map = new Map<string, boolean>();
      for (let i = 1; i < currentLayers.length; i++) {
        map.set(currentLayers[i].id, currentLayers[i].visible);
      }
      this.priorVisibilityMap = map;

      const nextLayers = currentLayers.map((l, idx) =>
        idx === 0 ? l : { ...l, visible: false }
      );
      this.pushLayerChange({ ...this.history.current, layers: nextLayers });
    } else {
      // Restore each layer's prior visibility state
      const savedMap = this.priorVisibilityMap;
      this.priorVisibilityMap = null;

      const nextLayers = currentLayers.map((l, idx) => {
        if (idx === 0) return l;
        const prior = savedMap.get(l.id);
        return prior !== undefined ? { ...l, visible: prior } : l;
      });
      this.pushLayerChange({ ...this.history.current, layers: nextLayers });
    }
  }

  /**
   * Resets project to initial state with background layer only.
   */
  newProject(): void {
    const bg = createInitialStack().layers[0];
    const initialStack: LayerStackState = {
      layers: [bg],
      activeLayerId: bg.id,
      selectedLayerIds: [bg.id],
      blendSpace: 'perceptual',
    };
    this.history.reset(initialStack);
    this.priorVisibilityMap = null;
    this._hasUnsavedChanges = false;
    this.notify(true);
  }

  // Transaction support for slider drags
  beginTransaction(): void {
    this.history.beginTransaction();
  }

  commit(): void {
    this.history.commit();
    this._hasUnsavedChanges = true;
    this.notify(false);
  }

  undo(): void {
    const prev = this.history.undo();
    if (prev) {
      this._hasUnsavedChanges = true;
      this.notify();
    }
  }

  redo(): void {
    const next = this.history.redo();
    if (next) {
      this._hasUnsavedChanges = true;
      this.notify();
    }
  }

  reset(initialState: LayerStackState = createInitialStack()): void {
    this.history.reset(initialState);
    this._hasUnsavedChanges = false;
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

export function useEditingMaskLayerId(): string | null {
  return useSyncExternalStore(
    (callback) => layerStore.subscribe(callback),
    () => layerStore.currentEditingMaskLayerId
  );
}

export function useMaskBrushSettings(): MaskBrushSettings {
  return useSyncExternalStore(
    (callback) => layerStore.subscribe(callback),
    () => layerStore.getBrushSettings()
  );
}
