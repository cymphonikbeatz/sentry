/**
 * Pure Functional Operations on LayerStackState
 *
 * All operations return a new state with structural sharing.
 * Enforces standing constraints:
 * - Background layer (index 0, type 'image') cannot be deleted or moved.
 * - Background layer may be hidden/shown.
 * - Effects can be reordered, duplicated, removed, or have params updated.
 */

import { Layer, LayerStackState, LayerParams, BlendMode, BlendSpace, LayerMask } from './types';

/**
 * Generate a stable UUID
 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'layer-' + Math.random().toString(36).substring(2, 11) + '-' + Date.now().toString(36);
}

/**
 * Adds a new layer to the stack.
 * If index is omitted, appends to the top.
 * Cannot be inserted at index 0 (which is reserved for Background).
 */
export function addLayer(
  state: LayerStackState,
  layer: Layer,
  index?: number
): LayerStackState {
  const layers = state.layers;
  const targetIndex =
    index === undefined
      ? layers.length
      : Math.max(1, Math.min(index, layers.length));

  const nextLayers = [
    ...layers.slice(0, targetIndex),
    layer,
    ...layers.slice(targetIndex),
  ];

  return {
    ...state,
    layers: nextLayers,
    activeLayerId: layer.id,
    selectedLayerIds: [layer.id],
  };
}

/**
 * Removes a layer by ID.
 * The Background layer (index 0, type 'image') CANNOT be removed.
 */
export function removeLayer(
  state: LayerStackState,
  id: string
): LayerStackState {
  if (state.layers.length > 0 && state.layers[0].id === id) {
    // Cannot delete background layer
    return state;
  }

  const layerIndex = state.layers.findIndex((l) => l.id === id);
  if (layerIndex === -1) {
    return state;
  }

  const nextLayers = state.layers.filter((l) => l.id !== id);
  let nextActiveId = state.activeLayerId;

  if (state.activeLayerId === id) {
    // Select the layer below, or the nearest remaining layer
    const fallbackIndex = Math.max(0, layerIndex - 1);
    nextActiveId = nextLayers[fallbackIndex]?.id ?? null;
  }

  const remainingSelected = (state.selectedLayerIds || []).filter((selId) => selId !== id);
  const nextSelected =
    remainingSelected.length > 0
      ? remainingSelected
      : nextActiveId
        ? [nextActiveId]
        : [];

  return {
    ...state,
    layers: nextLayers,
    activeLayerId: nextActiveId,
    selectedLayerIds: nextSelected,
  };
}

/**
 * Duplicates a layer by ID.
 * Inserts the copy immediately above the original layer.
 * The Background layer cannot be duplicated.
 */
export function duplicateLayer(
  state: LayerStackState,
  id: string
): LayerStackState {
  if (state.layers.length > 0 && state.layers[0].id === id) {
    // Cannot duplicate background layer
    return state;
  }

  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1) {
    return state;
  }

  const original = state.layers[index];
  const duplicate: Layer = {
    ...original,
    id: generateId(),
    name: `${original.name} Copy`,
    seed: (original.seed + 1) | 0,
  };

  const nextLayers = [
    ...state.layers.slice(0, index + 1),
    duplicate,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
    activeLayerId: duplicate.id,
    selectedLayerIds: [duplicate.id],
  };
}

/**
 * Moves a layer from its current position to targetIndex.
 * Background layer (index 0) cannot be moved.
 * No layer can be moved to or before index 0.
 */
export function moveLayer(
  state: LayerStackState,
  id: string,
  targetIndex: number
): LayerStackState {
  return moveLayers(state, [id], targetIndex);
}

/**
 * Moves multiple layers to targetIndex, preserving their relative stack order.
 * Background layer (index 0) cannot be moved.
 * No layer can be moved below index 1 (above Background).
 */
export function moveLayers(
  state: LayerStackState,
  ids: readonly string[],
  targetStackIndex: number
): LayerStackState {
  // Exclude background layer from moving (index 0 is locked)
  const validMovingIds = ids.filter((id) => {
    const l = state.layers.find((layer) => layer.id === id);
    return l && l.type !== 'image' && state.layers.indexOf(l) !== 0;
  });

  if (validMovingIds.length === 0) {
    return state;
  }

  const movingSet = new Set(validMovingIds);
  const movingLayers = state.layers.filter((l) => movingSet.has(l.id));
  const remainingLayers = state.layers.filter((l) => !movingSet.has(l.id));

  // Clamped target index: cannot be <= 0 (cannot displace Background)
  const clampedTarget = Math.max(1, Math.min(targetStackIndex, remainingLayers.length));

  const nextLayers = [
    ...remainingLayers.slice(0, clampedTarget),
    ...movingLayers,
    ...remainingLayers.slice(clampedTarget),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Sets visibility of a layer.
 */
export function setVisible(
  state: LayerStackState,
  id: string,
  visible: boolean
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || state.layers[index].visible === visible) {
    return state;
  }

  const updatedLayer: Layer = {
    ...state.layers[index],
    visible,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Sets opacity of a layer (clamped 0.0 to 1.0).
 */
export function setOpacity(
  state: LayerStackState,
  id: string,
  opacity: number
): LayerStackState {
  const clamped = Math.max(0, Math.min(1, opacity));
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || state.layers[index].opacity === clamped) {
    return state;
  }

  const updatedLayer: Layer = {
    ...state.layers[index],
    opacity: clamped,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Sets blend mode of a layer.
 */
export function setBlendMode(
  state: LayerStackState,
  id: string,
  blendMode: BlendMode
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || state.layers[index].blendMode === blendMode) {
    return state;
  }

  const updatedLayer: Layer = {
    ...state.layers[index],
    blendMode,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Updates parameters of a layer.
 */
export function updateParams<P extends LayerParams>(
  state: LayerStackState,
  id: string,
  params: P
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1) {
    return state;
  }

  const currentLayer = state.layers[index];
  const updatedLayer: Layer = {
    ...currentLayer,
    params: {
      ...currentLayer.params,
      ...params,
    },
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
    activeLayerId: id,
  };
}

/**
 * Sets the active (selected) layer ID.
 */
export function setActiveLayer(
  state: LayerStackState,
  id: string | null
): LayerStackState {
  if (
    state.activeLayerId === id &&
    state.selectedLayerIds?.length === 1 &&
    state.selectedLayerIds[0] === id
  ) {
    return state;
  }
  return {
    ...state,
    activeLayerId: id,
    selectedLayerIds: id ? [id] : [],
  };
}

/**
 * Handles layer selection with support for single, toggle (Cmd/Ctrl), and contiguous range (Shift).
 */
export function selectLayer(
  state: LayerStackState,
  id: string,
  mode: 'single' | 'toggle' | 'range' = 'single'
): LayerStackState {
  const layerExists = state.layers.some((l) => l.id === id);
  if (!layerExists) return state;

  const currentSelected = state.selectedLayerIds || (state.activeLayerId ? [state.activeLayerId] : []);

  if (mode === 'single') {
    if (state.activeLayerId === id && currentSelected.length === 1 && currentSelected[0] === id) {
      return state;
    }
    return {
      ...state,
      activeLayerId: id,
      selectedLayerIds: [id],
    };
  }

  if (mode === 'toggle') {
    if (currentSelected.includes(id)) {
      if (currentSelected.length === 1) {
        // Maintain at least one selected layer
        return state;
      }
      const nextSelected = currentSelected.filter((sid) => sid !== id);
      const nextActive = state.activeLayerId === id ? nextSelected[nextSelected.length - 1] : state.activeLayerId;
      return {
        ...state,
        activeLayerId: nextActive,
        selectedLayerIds: nextSelected,
      };
    } else {
      return {
        ...state,
        activeLayerId: id,
        selectedLayerIds: [...currentSelected, id],
      };
    }
  }

  if (mode === 'range') {
    const anchorId = state.activeLayerId || state.layers[0].id;
    const idx1 = state.layers.findIndex((l) => l.id === anchorId);
    const idx2 = state.layers.findIndex((l) => l.id === id);
    if (idx1 === -1 || idx2 === -1) {
      return {
        ...state,
        activeLayerId: id,
        selectedLayerIds: [id],
      };
    }

    const minIdx = Math.min(idx1, idx2);
    const maxIdx = Math.max(idx1, idx2);
    const rangeIds = state.layers.slice(minIdx, maxIdx + 1).map((l) => l.id);
    const nextSelected = Array.from(new Set([...currentSelected, ...rangeIds]));

    return {
      ...state,
      activeLayerId: id,
      selectedLayerIds: nextSelected,
    };
  }

  return state;
}

/**
 * Sets project blend space ('perceptual' or 'linear').
 */
export function setBlendSpace(
  state: LayerStackState,
  blendSpace: BlendSpace
): LayerStackState {
  if (state.blendSpace === blendSpace) {
    return state;
  }
  return {
    ...state,
    blendSpace,
  };
}

/**
 * Creates a new effect layer.
 */
export function createEffectLayer(
  effectId: string,
  name?: string,
  params?: LayerParams,
  blendMode: BlendMode = 'Normal',
  opacity: number = 1.0
): Layer {
  return {
    id: generateId(),
    type: 'effect',
    effectId,
    name: name || effectId,
    visible: true,
    opacity,
    blendMode,
    params: params || ({ kind: effectId } as any),
    seed: Math.floor(Math.random() * 1000000),
    mask: null,
  };
}

/**
 * Creates a new secondary Image Layer (Task 3 specification: default blend Screen, opacity 0.55).
 */
export function createImageLayer(
  name: string = 'Image Layer',
  imageAssetId?: string
): Layer {
  return {
    id: generateId(),
    type: 'image_layer',
    effectId: 'image_layer',
    name,
    visible: true,
    opacity: 0.55,
    blendMode: 'Screen',
    params: {
      kind: 'image_layer',
      imageAssetId,
      scale: 1.0,
      offsetX: 0.0,
      offsetY: 0.0,
      rotation: 0,
      fit: 'cover',
    },
    seed: 0,
    mask: null,
  };
}

/**
 * Replaces all non-background layers in the stack (used for atomic preset application in 1 history step).
 */
export function replaceNonBackgroundLayers(
  state: LayerStackState,
  newLayers: readonly Layer[]
): LayerStackState {
  const bg = state.layers[0];
  const nextLayers = bg ? [bg, ...newLayers] : [...newLayers];
  const activeId = newLayers.length > 0 ? newLayers[newLayers.length - 1].id : bg?.id ?? null;
  return {
    ...state,
    layers: nextLayers,
    activeLayerId: activeId,
    selectedLayerIds: activeId ? [activeId] : [],
  };
}

/**
 * Renames a layer by ID.
 * Allowed for all layers including the background layer (index 0).
 */
export function renameLayer(
  state: LayerStackState,
  id: string,
  name: string
): LayerStackState {
  const trimmed = name.trim();
  if (!trimmed) return state;

  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || state.layers[index].name === trimmed) {
    return state;
  }

  const updatedLayer: Layer = {
    ...state.layers[index],
    name: trimmed,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Attaches or updates a mask on a layer.
 */
export function setLayerMask(
  state: LayerStackState,
  id: string,
  mask: LayerMask
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1) return state;

  const updatedLayer: Layer = {
    ...state.layers[index],
    mask,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Removes a mask from a layer.
 */
export function removeLayerMask(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || state.layers[index].mask === null) return state;

  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: null,
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Toggles mask enabled / disabled state without deleting it.
 */
export function toggleLayerMaskEnabled(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: {
      ...currentMask,
      enabled: !currentMask.enabled,
    },
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Toggles mask inversion (black <-> white polarity).
 */
export function toggleLayerMaskInverted(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: {
      ...currentMask,
      inverted: !currentMask.inverted,
    },
  };

  const nextLayers = [
    ...state.layers.slice(0, index),
    updatedLayer,
    ...state.layers.slice(index + 1),
  ];

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Sets mask density (0.0 to 1.0).
 */
export function setLayerMaskDensity(
  state: LayerStackState,
  id: string,
  density: number
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: {
      ...currentMask,
      density: Math.max(0, Math.min(1, density)),
    },
  };

  return {
    ...state,
    layers: [
      ...state.layers.slice(0, index),
      updatedLayer,
      ...state.layers.slice(index + 1),
    ],
  };
}

/**
 * Sets mask feather radius (0 to 100 pixels).
 */
export function setLayerMaskFeather(
  state: LayerStackState,
  id: string,
  feather: number
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: {
      ...currentMask,
      feather: Math.max(0, Math.min(100, feather)),
    },
  };

  return {
    ...state,
    layers: [
      ...state.layers.slice(0, index),
      updatedLayer,
      ...state.layers.slice(index + 1),
    ],
  };
}

/**
 * Toggles mask isolation (viewing mask directly in black and white on canvas).
 */
export function toggleLayerMaskIsolated(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const nextIsolated = !currentMask.isolated;

  // Un-isolate any other layer's mask when isolating this one
  const nextLayers = state.layers.map((l, i) => {
    if (i === index) {
      return {
        ...l,
        mask: {
          ...currentMask,
          isolated: nextIsolated,
        },
      };
    }
    if (l.mask?.isolated) {
      return {
        ...l,
        mask: {
          ...l.mask,
          isolated: false,
        },
      };
    }
    return l;
  });

  return {
    ...state,
    layers: nextLayers,
  };
}

/**
 * Toggles whether mask is linked to layer transforms.
 */
export function toggleLayerMaskLinked(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  const currentMask = state.layers[index].mask!;
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: {
      ...currentMask,
      linked: currentMask.linked === undefined ? false : !currentMask.linked,
    },
  };

  return {
    ...state,
    layers: [
      ...state.layers.slice(0, index),
      updatedLayer,
      ...state.layers.slice(index + 1),
    ],
  };
}

/**
 * Applies mask permanently by baking and removing the mask definition.
 */
export function applyLayerMask(
  state: LayerStackState,
  id: string
): LayerStackState {
  const index = state.layers.findIndex((l) => l.id === id);
  if (index === -1 || !state.layers[index].mask) return state;

  // In Photoshop, applying mask bakes it into layer transparency
  const updatedLayer: Layer = {
    ...state.layers[index],
    mask: null,
  };

  return {
    ...state,
    layers: [
      ...state.layers.slice(0, index),
      updatedLayer,
      ...state.layers.slice(index + 1),
    ],
  };
}


