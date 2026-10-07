import React, { useState, useRef, useEffect } from 'react';
import './LayersPanel.css';
import {
  Eye,
  EyeOff,
  Sliders,
  Trash2,
  Copy,
  ChevronUp,
  ChevronDown,
  Sun,
  Palette,
  Image as ImageIcon,
  Lock,
  Unlock,
  Layers as LayersIcon,
  SquareDot,
  RotateCcw,
} from 'lucide-react';
import { useLayerStore, layerStore, useEditingMaskLayerId } from '../layers/store';
import { BlendMode } from '../layers/types';
import { MaskThumbnail } from './MaskThumbnail';
import { createEmptyMask } from '../layers/mask';
import { compositor } from '../layers/compositor';

export const BLEND_MODES: BlendMode[] = [
  'Normal',
  'Multiply',
  'Screen',
  'Overlay',
  'Lighten',
  'Soft Light',
];

// Opacity Slider with Trackpad / Mouse Wheel Scrubbing
interface LayerOpacitySliderProps {
  layerId: string;
  opacity: number;
  onChange: (value: number) => void;
}

export const LayerOpacitySlider: React.FC<LayerOpacitySliderProps> = ({
  layerId,
  opacity,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isWheelActiveRef = useRef<boolean>(false);
  const wheelTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const opacityPercent = Math.round(opacity * 100);

  const latestOpacityRef = useRef(opacity);
  latestOpacityRef.current = opacity;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const handleWheelAction = (deltaX: number, deltaY: number) => {
    // macOS trackpad horizontal swipe or vertical swipe
    const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : -deltaY;
    if (Math.abs(delta) < 0.1) return;

    const current = Math.round(latestOpacityRef.current * 100);
    // Smooth scrub: ~200px finger movement covers full 0-100% range
    const change = (delta / 200) * 100;
    const nextPercent = Math.max(0, Math.min(100, Math.round(current + change)));

    if (nextPercent !== current) {
      if (!isWheelActiveRef.current) {
        isWheelActiveRef.current = true;
        layerStore.beginTransaction();
      }
      if (wheelTimeoutRef.current) {
        clearTimeout(wheelTimeoutRef.current);
      }
      wheelTimeoutRef.current = setTimeout(() => {
        isWheelActiveRef.current = false;
        layerStore.commit();
      }, 200);

      onChangeRef.current(nextPercent);
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handleWheelAction(e.deltaX, e.deltaY);
    };

    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onNativeWheel);
      if (wheelTimeoutRef.current) {
        clearTimeout(wheelTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="opacity-control compact"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        handleWheelAction(e.deltaX, e.deltaY);
      }}
      title={`Opacity: ${opacityPercent}% (Scroll or swipe trackpad to adjust)`}
      data-testid={`layer-opacity-container-${layerId}`}
    >
      <input
        type="range"
        min="0"
        max="100"
        value={opacityPercent}
        className="opacity-slider"
        onPointerDown={(e) => {
          e.stopPropagation();
          layerStore.beginTransaction();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          layerStore.commit();
        }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        title={`Opacity: ${opacityPercent}%`}
        data-testid={`layer-opacity-${layerId}`}
      />
      <span className="opacity-val">{opacityPercent}%</span>
    </div>
  );
};

export const LayersPanel: React.FC = () => {
  const layers = useLayerStore((s) => s.layers);
  const activeLayerId = useLayerStore((s) => s.activeLayerId);
  const selectedLayerIds = useLayerStore(
    (s) => s.selectedLayerIds || (s.activeLayerId ? [s.activeLayerId] : [])
  );
  const isComparing = useLayerStore(() => layerStore.isComparingOriginal);
  const editingMaskLayerId = useEditingMaskLayerId();

  // Inline rename state
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Pointer-based Drag and Drop Reordering State
  const [dropTarget, setDropTarget] = useState<{
    targetLayerId: string;
    position: 'above' | 'below';
  } | null>(null);
  const [activeDragIds, setActiveDragIds] = useState<readonly string[] | null>(null);

  const dragStateRef = useRef<{
    isPointerDown: boolean;
    isDragging: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    layerId: string;
    targetElement: HTMLElement | null;
    movingIds: readonly string[];
  }>({
    isPointerDown: false,
    isDragging: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    layerId: '',
    targetElement: null,
    movingIds: [],
  });

  const wasJustDraggedRef = useRef(false);

  useEffect(() => {
    if (editingLayerId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingLayerId]);

  // In Photoshop / image editors, the visually topmost layer is rendered at the top of the list
  // The stack array is bottom-to-top (layers[0] is Background)
  const displayLayers = [...layers].map((layer, index) => ({ layer, stackIndex: index })).reverse();

  const handleSelectLayer = (e: React.MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey) {
      layerStore.selectLayer(id, 'toggle');
    } else if (e.shiftKey) {
      layerStore.selectLayer(id, 'range');
    } else {
      layerStore.selectLayer(id, 'single');
    }
  };

  const handleRowPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    layerId: string,
    isBackground: boolean
  ) => {
    if (e.button !== 0 || isBackground || editingLayerId === layerId) return;

    // Do not initiate drag if pointer down originated on interactive controls
    const target = e.target as HTMLElement;
    if (
      target.closest(
        'button, input, select, textarea, .mask-thumb-box, .opacity-control'
      )
    ) {
      return;
    }

    let movingIds: string[];
    if (selectedLayerIds.includes(layerId)) {
      movingIds = selectedLayerIds.filter((id) => {
        const l = layers.find((item) => item.id === id);
        return l && l.type !== 'image' && layers.indexOf(l) !== 0;
      });
    } else {
      movingIds = [layerId];
    }

    if (movingIds.length === 0) return;

    dragStateRef.current = {
      isPointerDown: true,
      isDragging: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      layerId,
      targetElement: e.currentTarget,
      movingIds,
    };
  };

  const handleRowPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.isPointerDown) return;

    if (!state.isDragging) {
      const dist = Math.hypot(e.clientX - state.startX, e.clientY - state.startY);
      if (dist > 4) {
        state.isDragging = true;
        wasJustDraggedRef.current = true;
        if (state.targetElement && typeof state.targetElement.setPointerCapture === 'function') {
          try {
            state.targetElement.setPointerCapture(state.pointerId);
          } catch {
            // Ignore if pointer capture fails in test environment
          }
        }
        setActiveDragIds(state.movingIds);
      }
    }

    if (state.isDragging) {
      const elem = document.elementFromPoint(e.clientX, e.clientY);
      let rowUnder = elem?.closest('.layer-row') as HTMLElement | null;

      // If pointer is in the gap between rows or slightly offset
      if (!rowUnder && elem) {
        const list = elem.closest('.layers-list');
        if (list) {
          rowUnder =
            (document.elementFromPoint(e.clientX, e.clientY - 3)?.closest('.layer-row') as HTMLElement | null) ||
            (document.elementFromPoint(e.clientX, e.clientY + 3)?.closest('.layer-row') as HTMLElement | null);
        }
      }

      if (rowUnder) {
        const targetId = rowUnder.getAttribute('data-layer-id');
        const targetStackIdxStr = rowUnder.getAttribute('data-stack-index');
        if (targetId && targetStackIdxStr !== null) {
          const targetStackIndex = parseInt(targetStackIdxStr, 10);
          const rect = rowUnder.getBoundingClientRect();
          const isTopHalf = e.clientY < rect.top + rect.height / 2;
          let pos: 'above' | 'below' = isTopHalf ? 'above' : 'below';

          // Background layer is at stack index 0; nothing can be dropped below Background
          if (targetStackIndex === 0 && pos === 'below') {
            pos = 'above';
          }

          setDropTarget({
            targetLayerId: targetId,
            position: pos,
          });
          return;
        }
      }

      // If cursor is near top or bottom of .layers-list
      if (elem) {
        const listElem = elem.closest('.layers-list') as HTMLElement | null;
        if (listElem) {
          const allRows = Array.from(listElem.querySelectorAll('.layer-row')) as HTMLElement[];
          if (allRows.length > 0) {
            const firstRow = allRows[0];
            const lastRow = allRows[allRows.length - 1];
            const firstRect = firstRow.getBoundingClientRect();
            const lastRect = lastRow.getBoundingClientRect();
            if (e.clientY <= firstRect.top) {
              const targetId = firstRow.getAttribute('data-layer-id');
              if (targetId) {
                setDropTarget({ targetLayerId: targetId, position: 'above' });
                return;
              }
            } else if (e.clientY >= lastRect.bottom) {
              const targetId = lastRow.getAttribute('data-layer-id');
              if (targetId) {
                setDropTarget({ targetLayerId: targetId, position: 'above' });
                return;
              }
            }
          }
        }
      }

      setDropTarget(null);
    }
  };

  const handleRowPointerUp = () => {
    const state = dragStateRef.current;
    if (!state.isPointerDown) return;

    const wasDragging = state.isDragging;
    const movingIds = state.movingIds;
    const currentDrop = dropTarget;
    const draggedLayerId = state.layerId;

    if (state.targetElement && wasDragging && typeof state.targetElement.releasePointerCapture === 'function') {
      try {
        if (state.targetElement.hasPointerCapture?.(state.pointerId)) {
          state.targetElement.releasePointerCapture(state.pointerId);
        }
      } catch {
        // Ignore
      }
    }

    dragStateRef.current = {
      isPointerDown: false,
      isDragging: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      layerId: '',
      targetElement: null,
      movingIds: [],
    };
    setActiveDragIds(null);
    setDropTarget(null);

    if (wasDragging) {
      if (currentDrop && movingIds.length > 0) {
        const { targetLayerId, position } = currentDrop;
        if (!movingIds.includes(targetLayerId)) {
          const remainingLayers = layers.filter((l) => !movingIds.includes(l.id));
          const targetIdxInRemaining = remainingLayers.findIndex((l) => l.id === targetLayerId);
          if (targetIdxInRemaining !== -1) {
            const insertIdx = position === 'above' ? targetIdxInRemaining + 1 : targetIdxInRemaining;
            const clampedIdx = Math.max(1, Math.min(insertIdx, remainingLayers.length));
            layerStore.moveLayers(movingIds, clampedIdx);
            layerStore.selectLayer(draggedLayerId, 'single');
          }
        }
      }
      setTimeout(() => {
        wasJustDraggedRef.current = false;
      }, 50);
    } else {
      wasJustDraggedRef.current = false;
    }
  };

  const handleRowPointerCancel = () => {
    const state = dragStateRef.current;
    if (state.targetElement && state.isDragging && typeof state.targetElement.releasePointerCapture === 'function') {
      try {
        if (state.targetElement.hasPointerCapture?.(state.pointerId)) {
          state.targetElement.releasePointerCapture(state.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    dragStateRef.current = {
      isPointerDown: false,
      isDragging: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      layerId: '',
      targetElement: null,
      movingIds: [],
    };
    setActiveDragIds(null);
    setDropTarget(null);
    wasJustDraggedRef.current = false;
  };

  const handleRowClick = (e: React.MouseEvent, id: string) => {
    if (wasJustDraggedRef.current) {
      e.stopPropagation();
      return;
    }
    handleSelectLayer(e, id);
  };

  const handleToggleVisibility = (id: string, current: boolean) => {
    layerStore.setVisible(id, !current);
  };

  const handleOpacityChange = (id: string, value: number) => {
    layerStore.setOpacity(id, value / 100);
  };

  const handleBlendModeChange = (id: string, mode: BlendMode) => {
    layerStore.setBlendMode(id, mode);
  };

  const handleDuplicate = (id: string) => {
    layerStore.duplicateLayer(id);
  };

  const handleRemove = (id: string) => {
    layerStore.removeLayer(id);
  };

  const handleMoveUp = (id: string, stackIndex: number) => {
    layerStore.moveLayer(id, stackIndex + 1);
  };

  const handleMoveDown = (id: string, stackIndex: number) => {
    layerStore.moveLayer(id, stackIndex - 1);
  };

  const handleStartRename = (id: string, currentName: string) => {
    setEditingLayerId(id);
    setEditingName(currentName);
  };

  const handleCommitRename = (id: string) => {
    if (editingName.trim()) {
      layerStore.renameLayer(id, editingName.trim());
    }
    setEditingLayerId(null);
  };

  const handleCancelRename = () => {
    setEditingLayerId(null);
  };

  const getLayerIcon = (effectId?: string, type?: string) => {
    if (type === 'image') return <ImageIcon size={13} style={{ color: '#38bdf8' }} />;
    if (effectId === 'exposure') return <Sun size={13} style={{ color: 'var(--accent)' }} />;
    if (effectId === 'solid_color') return <Palette size={13} style={{ color: '#f43f5e' }} />;
    return <Sliders size={13} style={{ color: '#a78bfa' }} />;
  };

  return (
    <aside className="layers-panel">
      {/* Photoshop / Resolve Panel Header */}
      <div className="layers-header">
        <div className="layers-header-title">
          <LayersIcon size={13} />
          <span>Layers</span>
          <span className="layers-counter">{layers.length}</span>
        </div>

        {/* Global Toggle All Effects Control (Priority 2 Item 11) */}
        <button
          className={`global-compare-btn ${isComparing ? 'active' : ''}`}
          onClick={() => layerStore.toggleAllEffects()}
          title={
            isComparing
              ? 'Restore all layer visibilities'
              : 'Hide all effects to compare with original'
          }
          aria-pressed={isComparing}
        >
          {isComparing ? <EyeOff size={13} /> : <Eye size={13} />}
          <span>{isComparing ? 'Original' : 'Effects'}</span>
        </button>
      </div>

      <div className="layers-list">
        {displayLayers.map(({ layer, stackIndex }) => {
          const isSelected = selectedLayerIds.includes(layer.id);
          const isActive = layer.id === activeLayerId;
          const isBackground = layer.type === 'image' || stackIndex === 0;
          const isLocked = isBackground ? (layer.locked !== false) : false;
          const isEditing = editingLayerId === layer.id;
          const isDropHovered = dropTarget?.targetLayerId === layer.id;
          const isDraggingRow = activeDragIds?.includes(layer.id) ?? false;

          return (
            <div
              key={layer.id}
              className={`layer-row ${isSelected ? 'selected' : ''} ${isActive ? 'active-selected' : ''} ${
                !layer.visible ? 'hidden-layer' : ''
              } ${isBackground ? 'background-row' : ''} ${isDraggingRow ? 'is-dragging' : ''}`}
              data-layer-id={layer.id}
              data-stack-index={stackIndex}
              onPointerDown={(e) => handleRowPointerDown(e, layer.id, isLocked)}
              onPointerMove={handleRowPointerMove}
              onPointerUp={handleRowPointerUp}
              onPointerCancel={handleRowPointerCancel}
              onClick={(e) => handleRowClick(e, layer.id)}
              data-testid={`layer-row-${layer.id}`}
            >
              {isDropHovered && (
                <div className={`layer-drop-indicator ${dropTarget.position}`} />
              )}
              {/* Row Left: Eye, Type Icon, Name */}
              <div className="layer-row-main">
                <button
                  className={`layer-eye-btn ${!layer.visible ? 'disabled' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleVisibility(layer.id, layer.visible);
                  }}
                  title={layer.visible ? 'Hide layer' : 'Show layer'}
                  data-testid={`layer-eye-${layer.id}`}
                >
                  {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <div className="layer-thumbnails-group">
                  <div
                    className={`layer-type-badge ${isSelected && !editingMaskLayerId ? 'active-target' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      layerStore.selectLayer(layer.id, 'single');
                      layerStore.setEditingMaskLayerId(null);
                    }}
                    title="Layer content (click to edit)"
                    data-testid={`layer-thumb-${layer.id}`}
                  >
                    {getLayerIcon(layer.effectId, layer.type)}
                  </div>

                  {layer.mask && (
                    <div className="layer-mask-thumb-group">
                      <div
                        className={`mask-thumb-box ${isSelected && editingMaskLayerId === layer.id ? 'active-target' : ''} ${
                          !layer.mask.enabled ? 'disabled' : ''
                        } ${layer.mask.isolated ? 'isolated' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.shiftKey) {
                            // Shift-click: Disable / Enable mask (Photoshop parity)
                            layerStore.toggleLayerMaskEnabled(layer.id);
                          } else if (e.altKey) {
                            // Alt/Option-click: Isolate mask in grayscale view (Photoshop parity)
                            layerStore.toggleLayerMaskIsolated(layer.id);
                          } else {
                            layerStore.selectLayer(layer.id, 'single');
                            layerStore.setEditingMaskLayerId(layer.id);
                          }
                        }}
                        title={`Layer mask (${!layer.mask.enabled ? 'disabled' : layer.mask.isolated ? 'isolated grayscale' : 'active'}). Shift+click to disable. Alt+click to isolate.`}
                        data-testid={`mask-thumb-${layer.id}`}
                      >
                        <MaskThumbnail mask={layer.mask} />
                        {!layer.mask.enabled && <div className="mask-disabled-strike" />}
                        {layer.mask.isolated && <div className="mask-isolated-badge">ISO</div>}
                      </div>

                      <button
                        type="button"
                        className="mask-mini-action-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          layerStore.toggleLayerMaskInverted(layer.id);
                        }}
                        title="Invert mask"
                        data-testid={`mask-invert-${layer.id}`}
                      >
                        <RotateCcw size={9} />
                      </button>
                      <button
                        type="button"
                        className={`mask-mini-action-btn ${!layer.mask.enabled ? 'disabled' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          layerStore.toggleLayerMaskEnabled(layer.id);
                        }}
                        title={layer.mask.enabled ? 'Disable mask' : 'Enable mask'}
                        data-testid={`mask-toggle-${layer.id}`}
                      >
                        {layer.mask.enabled ? <Eye size={9} /> : <EyeOff size={9} />}
                      </button>
                    </div>
                  )}
                </div>

                <div className="layer-name-container">
                  {isEditing ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="layer-rename-input"
                      value={editingName}
                      data-testid={`layer-rename-input-${layer.id}`}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitRename(layer.id);
                        if (e.key === 'Escape') handleCancelRename();
                      }}
                      onBlur={() => handleCommitRename(layer.id)}
                      onClick={(e) => e.stopPropagation()}
                      autoFocus
                    />
                  ) : (
                    <span
                      className="layer-name"
                      data-testid={`layer-name-${layer.id}`}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleStartRename(layer.id, layer.name);
                      }}
                      title={layer.name}
                    >
                      {layer.name}
                    </span>
                  )}
                </div>
              </div>

              {/* Row Right: Compact Inline Controls & Actions */}
              <div className="layer-inline-controls" onClick={(e) => e.stopPropagation()}>
                {isBackground && (
                  <button
                    type="button"
                    className={`background-lock-toggle-btn ${isLocked ? 'locked' : 'unlocked'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      layerStore.toggleLayerLock(layer.id);
                    }}
                    title={
                      isLocked
                        ? 'Base layer locked (click to unlock)'
                        : 'Base layer unlocked (click to lock as base)'
                    }
                    data-testid={`layer-lock-toggle-${layer.id}`}
                  >
                    {isLocked ? <Lock size={10} /> : <Unlock size={10} />}
                    <span>{isLocked ? 'BASE' : ''}</span>
                  </button>
                )}

                {!isLocked && (
                  <>
                    <select
                      className="blend-mode-select compact"
                      value={layer.blendMode}
                      onChange={(e) =>
                        handleBlendModeChange(layer.id, e.target.value as BlendMode)
                      }
                      title={`Blend Mode: ${layer.blendMode}`}
                      data-testid={`layer-blend-${layer.id}`}
                    >
                      {BLEND_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>

                    <LayerOpacitySlider
                      layerId={layer.id}
                      opacity={layer.opacity}
                      onChange={(val) => handleOpacityChange(layer.id, val)}
                    />
                  </>
                )}

                {!isBackground && (
                  <button
                    className="layer-row-delete-btn"
                    onClick={() => handleRemove(layer.id)}
                    title="Delete Layer"
                    data-testid={`layer-delete-${layer.id}`}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="layers-footer">
        <span className="layers-footer-info">
          {layers.length} layers • Bottom to Top
        </span>
        <div className="layers-footer-actions">
          {(() => {
            const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
            const isBg = activeIndex === 0;
            const canActiveMoveUp = !isBg && activeIndex > 0 && activeIndex < layers.length - 1;
            const canActiveMoveDown = !isBg && activeIndex > 1;

            const nonBgSelected = selectedLayerIds.filter((id) => {
              const l = layers.find((layer) => layer.id === id);
              return l && l.type !== 'image' && layers.indexOf(l) !== 0;
            });

            return (
              <>
                <button
                  className="footer-action-btn"
                  disabled={!canActiveMoveUp}
                  onClick={() => activeLayerId && handleMoveUp(activeLayerId, activeIndex)}
                  title="Move Selected Layer Up"
                  data-testid="footer-move-up"
                >
                  <ChevronUp size={12} />
                </button>
                <button
                  className="footer-action-btn"
                  disabled={!canActiveMoveDown}
                  onClick={() => activeLayerId && handleMoveDown(activeLayerId, activeIndex)}
                  title="Move Selected Layer Down"
                  data-testid="footer-move-down"
                >
                  <ChevronDown size={12} />
                </button>
                <button
                  className="footer-action-btn"
                  disabled={!activeLayerId || !layers.find((l) => l.id === activeLayerId) || !!layers.find((l) => l.id === activeLayerId)?.mask}
                  onClick={() => {
                    if (!activeLayerId) return;
                    const l = layers.find((layer) => layer.id === activeLayerId);
                    if (!l || l.mask) return;
                    const dims = compositor.baseDimensions;
                    const w = dims.width > 0 ? dims.width : 2048;
                    const h = dims.height > 0 ? dims.height : 2048;
                    const mask = createEmptyMask(w, h, 255);
                    layerStore.setLayerMask(l.id, mask);
                    layerStore.setEditingMaskLayerId(l.id);
                  }}
                  title="Add Layer Mask to Selected Layer"
                  data-testid="footer-add-mask"
                >
                  <SquareDot size={12} />
                </button>
                <button
                  className="footer-action-btn"
                  disabled={!activeLayerId || isBg}
                  onClick={() => activeLayerId && handleDuplicate(activeLayerId)}
                  title="Duplicate Selected Layer"
                  data-testid="footer-duplicate"
                >
                  <Copy size={12} />
                </button>
                <button
                  className="footer-action-btn delete"
                  disabled={nonBgSelected.length === 0}
                  onClick={() => {
                    layerStore.beginTransaction();
                    for (const id of nonBgSelected) {
                      layerStore.removeLayer(id);
                    }
                    layerStore.commit();
                  }}
                  title={nonBgSelected.length > 1 ? `Delete ${nonBgSelected.length} Selected Layers` : 'Delete Selected Layer'}
                  data-testid="footer-delete"
                >
                  <Trash2 size={12} />
                </button>
              </>
            );
          })()}
        </div>
      </div>
    </aside>
  );
};
