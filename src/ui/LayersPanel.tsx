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
} from 'lucide-react';
import { useLayerStore, layerStore } from '../layers/store';
import { BlendMode } from '../layers/types';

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
  const isComparing = useLayerStore(() => layerStore.isComparingOriginal);

  // Inline rename state
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingLayerId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingLayerId]);

  // In Photoshop / image editors, the visually topmost layer is rendered at the top of the list
  // The stack array is bottom-to-top (layers[0] is Background)
  const displayLayers = [...layers].map((layer, index) => ({ layer, stackIndex: index })).reverse();

  const handleSelectLayer = (id: string) => {
    layerStore.setActiveLayer(id);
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
          const isSelected = layer.id === activeLayerId;
          const isBackground = layer.type === 'image' || stackIndex === 0;
          const opacityPercent = Math.round(layer.opacity * 100);
          const canMoveUp = !isBackground && stackIndex < layers.length - 1;
          const canMoveDown = !isBackground && stackIndex > 1;
          const isEditing = editingLayerId === layer.id;

          return (
            <div
              key={layer.id}
              className={`layer-row ${isSelected ? 'selected' : ''} ${
                !layer.visible ? 'hidden-layer' : ''
              } ${isBackground ? 'background-row' : ''}`}
              onClick={() => handleSelectLayer(layer.id)}
            >
              {/* Row Left: Eye, Type Icon, Name */}
              <div className="layer-row-main">
                <button
                  className={`layer-eye-btn ${!layer.visible ? 'disabled' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleVisibility(layer.id, layer.visible);
                  }}
                  title={layer.visible ? 'Hide layer' : 'Show layer'}
                >
                  {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <div className="layer-type-badge">
                  {getLayerIcon(layer.effectId, layer.type)}
                </div>

                <div className="layer-name-container">
                  {isEditing ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="layer-rename-input"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitRename(layer.id);
                        if (e.key === 'Escape') handleCancelRename();
                      }}
                      onBlur={() => handleCommitRename(layer.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span
                      className="layer-name"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleStartRename(layer.id, layer.name);
                      }}
                      title="Double-click to rename"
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
                    />
                    <span className="opacity-val">{opacityPercent}%</span>
                  </div>

                  <div className="layer-row-actions">
                    <button
                      className="layer-action-btn"
                      disabled={!canMoveUp}
                      onClick={() => handleMoveUp(layer.id, stackIndex)}
                      title="Move Up"
                    >
                      <ChevronUp size={11} />
                    </button>
                    <button
                      className="layer-action-btn"
                      disabled={!canMoveDown}
                      onClick={() => handleMoveDown(layer.id, stackIndex)}
                      title="Move Down"
                    >
                      <ChevronDown size={11} />
                    </button>
                    <button
                      className="layer-action-btn"
                      onClick={() => handleDuplicate(layer.id)}
                      title="Duplicate Layer"
                    >
                      <Copy size={11} />
                    </button>
                    <button
                      className="layer-action-btn delete"
                      onClick={() => handleRemove(layer.id)}
                      title="Delete Layer"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="layers-footer">
        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          {layers.length} layers • Bottom to Top
        </span>
      </div>
    </aside>
  );
};
