import React from 'react';
import { Eye, EyeOff, Layers, Sliders, Trash2, Plus } from 'lucide-react';
import { Layer, BlendMode } from '../layers/types';

export const BLEND_MODES: BlendMode[] = [
  'Normal',
  'Multiply',
  'Screen',
  'Overlay',
  'Lighten',
  'Soft Light',
];

interface LayersPanelProps {
  layers: Layer[];
  activeLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onUpdateOpacity: (id: string, opacity: number) => void;
  onUpdateBlendMode: (id: string, blendMode: BlendMode) => void;
  onRemoveLayer: (id: string) => void;
  onAddLayer: () => void;
}

export const LayersPanel: React.FC<LayersPanelProps> = ({
  layers,
  activeLayerId,
  onSelectLayer,
  onToggleVisibility,
  onUpdateOpacity,
  onUpdateBlendMode,
  onRemoveLayer,
  onAddLayer,
}) => {
  return (
    <aside className="layers-panel">
      <div className="layers-header">
        <span>Layers</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="layers-counter">{layers.length}</span>
          <button
            onClick={onAddLayer}
            title="Add test layer"
            style={{
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
            }}
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="layers-list">
        {layers.length === 0 ? (
          <div className="layers-empty-state">
            <Layers size={36} className="layers-empty-icon" />
            <div className="layers-empty-text">
              No layers yet — add one from the sidebar
            </div>
            <div className="layers-empty-subtext">
              Click &quot;⚡ Test Effect&quot; in the sidebar DEBUG section
            </div>
          </div>
        ) : (
          layers.map((layer) => {
            const isSelected = layer.id === activeLayerId;
            const opacityPercent = Math.round(layer.opacity * 100);

            return (
              <div
                key={layer.id}
                className={`layer-row ${isSelected ? 'selected' : ''} ${
                  !layer.visible ? 'hidden-layer' : ''
                }`}
                onClick={() => onSelectLayer(layer.id)}
              >
                {/* Row Header: Eye, Thumbnail, Name, Delete */}
                <div className="layer-row-top">
                  <button
                    className={`layer-eye-btn ${!layer.visible ? 'disabled' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisibility(layer.id);
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                  >
                    {layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>

                  <div className="layer-thumb-placeholder">
                    {layer.thumbnailUrl ? (
                      <img
                        src={layer.thumbnailUrl}
                        alt=""
                        className="layer-thumb-img"
                      />
                    ) : (
                      <Sliders size={16} />
                    )}
                  </div>

                  <div className="layer-meta">
                    <span className="layer-name">{layer.name}</span>
                    <span className="layer-category-tag">
                      {layer.category || layer.type}
                    </span>
                  </div>

                  <button
                    className="layer-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveLayer(layer.id);
                    }}
                    title="Delete layer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {/* Row Controls: Blend Mode & Opacity Slider */}
                <div
                  className="layer-row-controls"
                  onClick={(e) => e.stopPropagation()}
                >
                  <select
                    className="blend-mode-select"
                    value={layer.blendMode}
                    onChange={(e) =>
                      onUpdateBlendMode(layer.id, e.target.value as BlendMode)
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
                      onChange={(e) =>
                        onUpdateOpacity(
                          layer.id,
                          parseFloat(e.target.value) / 100
                        )
                      }
                      title={`Opacity: ${opacityPercent}%`}
                    />
                    <span className="opacity-val">{opacityPercent}%</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="layers-footer">
        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          {layers.length > 0 ? `${layers.length} active` : 'Stack empty'}
        </span>
        <button
          className="layers-footer-btn"
          onClick={onAddLayer}
          title="Add test layer to stack"
        >
          <Plus size={13} />
          <span>New Layer</span>
        </button>
      </div>
    </aside>
  );
};
