import React, { useState, useRef, useEffect } from 'react';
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

  // Drag and drop reordering state
  const [dropTarget, setDropTarget] = useState<{
    targetStackIndex: number;
    position: 'above' | 'below';
  } | null>(null);
  const draggedIdsRef = useRef<readonly string[]>([]);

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

  const handleDragStart = (e: React.DragEvent, id: string) => {
    let ids = selectedLayerIds;
    if (!selectedLayerIds.includes(id)) {
      layerStore.selectLayer(id, 'single');
      ids = [id];
    }
    // Filter out background layer
    ids = ids.filter((lId) => {
      const l = layers.find((layer) => layer.id === lId);
      return l && l.type !== 'image' && layers.indexOf(l) !== 0;
    });

    draggedIdsRef.current = ids;
    e.dataTransfer.setData('text/plain', JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, stackIndex: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const isTopHalf = e.clientY < rect.top + rect.height / 2;
    setDropTarget({
      targetStackIndex: stackIndex,
      position: isTopHalf ? 'above' : 'below',
    });
  };

  const handleDrop = (e: React.DragEvent, stackIndex: number) => {
    e.preventDefault();
    const movingIds = draggedIdsRef.current;
    const target = dropTarget;
    setDropTarget(null);
    if (!movingIds || movingIds.length === 0) return;

    // Visual 'above' in top-to-bottom list corresponds to higher stackIndex
    const destIndex = target?.position === 'above' ? stackIndex + 1 : stackIndex;
    layerStore.moveLayers(movingIds, destIndex);
  };

  const handleDragEnd = () => {
    setDropTarget(null);
    draggedIdsRef.current = [];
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
          const opacityPercent = Math.round(layer.opacity * 100);
          const isEditing = editingLayerId === layer.id;
          const isDropHovered = dropTarget?.targetStackIndex === stackIndex;

          return (
            <div
              key={layer.id}
              className={`layer-row ${isSelected ? 'selected' : ''} ${isActive ? 'active-selected' : ''} ${
                !layer.visible ? 'hidden-layer' : ''
              } ${isBackground ? 'background-row' : ''}`}
              draggable={!isBackground && !isEditing}
              onDragStart={(e) => handleDragStart(e, layer.id)}
              onDragOver={(e) => handleDragOver(e, stackIndex)}
              onDrop={(e) => handleDrop(e, stackIndex)}
              onDragEnd={handleDragEnd}
              onClick={(e) => handleSelectLayer(e, layer.id)}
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
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          layerStore.selectLayer(layer.id, 'single');
                          layerStore.setEditingMaskLayerId(layer.id);
                        }}
                        title={`Layer mask (${layer.mask.enabled ? (layer.mask.inverted ? 'inverted' : 'normal') : 'disabled'}). Click to paint mask.`}
                        data-testid={`mask-thumb-${layer.id}`}
                      >
                        <MaskThumbnail mask={layer.mask} />
                        {!layer.mask.enabled && <div className="mask-disabled-strike" />}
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

                {isBackground && (
                  <span className="background-lock-badge" title="Base background image (locked)">
                    <Lock size={10} />
                    <span>BASE</span>
                  </span>
                )}
              </div>

              {/* Row Right: Compact Inline Controls & Actions */}
              {!isBackground ? (
                <div className="layer-inline-controls" onClick={(e) => e.stopPropagation()}>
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

                  <div className="opacity-control compact">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={opacityPercent}
                      className="opacity-slider"
                      onPointerDown={() => layerStore.beginTransaction()}
                      onPointerUp={() => layerStore.commit()}
                      onChange={(e) =>
                        handleOpacityChange(layer.id, parseFloat(e.target.value))
                      }
                      title={`Opacity: ${opacityPercent}%`}
                      data-testid={`layer-opacity-${layer.id}`}
                    />
                    <span className="opacity-val">{opacityPercent}%</span>
                  </div>

                  <button
                    className="layer-row-delete-btn"
                    onClick={() => handleRemove(layer.id)}
                    title="Delete Layer"
                    data-testid={`layer-delete-${layer.id}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ) : null}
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
