import React from 'react';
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

  const getLayerIcon = (effectId?: string, type?: string) => {
    if (type === 'image') return <ImageIcon size={15} style={{ color: '#38bdf8' }} />;
    if (effectId === 'exposure') return <Sun size={15} style={{ color: 'var(--accent)' }} />;
    if (effectId === 'solid_color') return <Palette size={15} style={{ color: '#f43f5e' }} />;
    return <Sliders size={15} />;
  };

  return (
    <aside className="layers-panel">
      <div className="layers-header">
        <span>Layers Stack</span>
        <span className="layers-counter">{layers.length}</span>
      </div>

      <div className="layers-list">
        {displayLayers.map(({ layer, stackIndex }) => {
          const isSelected = layer.id === activeLayerId;
          const isBackground = layer.type === 'image' || stackIndex === 0;
          const opacityPercent = Math.round(layer.opacity * 100);
          const canMoveUp = !isBackground && stackIndex < layers.length - 1;
          const canMoveDown = !isBackground && stackIndex > 1;

          return (
            <div
              key={layer.id}
              className={`layer-row ${isSelected ? 'selected' : ''} ${
                !layer.visible ? 'hidden-layer' : ''
              }`}
              onClick={() => handleSelectLayer(layer.id)}
            >
              {/* Row Header: Eye, Icon, Name, Actions */}
              <div className="layer-row-top">
                <button
                  className={`layer-eye-btn ${!layer.visible ? 'disabled' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleVisibility(layer.id, layer.visible);
                  }}
                  title={layer.visible ? 'Hide layer' : 'Show layer'}
                >
                  {layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>

                <div className="layer-thumb-placeholder">
                  {getLayerIcon(layer.effectId, layer.type)}
                </div>

                <div className="layer-meta">
                  <span className="layer-name">{layer.name}</span>
                  <span className="layer-category-tag">
                    {isBackground ? 'SOURCE' : layer.effectId?.toUpperCase() || 'EFFECT'}
                  </span>
                </div>

                {/* Move & Action buttons */}
                <div className="layer-row-actions" onClick={(e) => e.stopPropagation()}>
                  {!isBackground && (
                    <>
                      <button
                        className="layer-action-btn"
                        disabled={!canMoveUp}
                        onClick={() => handleMoveUp(layer.id, stackIndex)}
                        title="Move Up"
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        className="layer-action-btn"
                        disabled={!canMoveDown}
                        onClick={() => handleMoveDown(layer.id, stackIndex)}
                        title="Move Down"
                      >
                        <ChevronDown size={13} />
                      </button>
                      <button
                        className="layer-action-btn"
                        onClick={() => handleDuplicate(layer.id)}
                        title="Duplicate Layer"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        className="layer-action-btn delete"
                        onClick={() => handleRemove(layer.id)}
                        title="Delete Layer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Row Controls: Blend Mode & Opacity Slider */}
              {!isBackground && (
                <div
                  className="layer-row-controls"
                  onClick={(e) => e.stopPropagation()}
                >
                  <select
                    className="blend-mode-select"
                    value={layer.blendMode}
                    onChange={(e) =>
                      handleBlendModeChange(layer.id, e.target.value as BlendMode)
                    }
                  >
                    {BLEND_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>

                  <div className="opacity-control">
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
                </div>
              )}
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
