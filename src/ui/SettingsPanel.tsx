import React from 'react';
import { useLayerStore, layerStore } from '../layers/store';
import { getEffect, ParamSchemaItem } from '../effects/registry';
import { Sliders, Image as ImageIcon, Sparkles } from 'lucide-react';

export const SettingsPanel: React.FC = () => {
  const activeLayerId = useLayerStore((s) => s.activeLayerId);
  const layers = useLayerStore((s) => s.layers);
  const blendSpace = useLayerStore((s) => s.blendSpace);

  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const effectDef = activeLayer?.effectId ? getEffect(activeLayer.effectId) : undefined;

  const handleSliderChange = (key: string, value: number) => {
    if (!activeLayer) return;
    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
    layerStore.updateParams(activeLayer.id, {
      ...currentParams,
      [key]: value,
    } as any);
  };

  const handleToggleChange = (key: string, value: boolean) => {
    if (!activeLayer) return;
    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
    layerStore.updateParams(activeLayer.id, {
      ...currentParams,
      [key]: value,
    } as any);
  };

  const handleSelectChange = (key: string, value: string) => {
    if (!activeLayer) return;
    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
    layerStore.updateParams(activeLayer.id, {
      ...currentParams,
      [key]: value,
    } as any);
  };

  const handleColorChange = (key: string, value: string) => {
    if (!activeLayer) return;
    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
    layerStore.updateParams(activeLayer.id, {
      ...currentParams,
      [key]: value,
    } as any);
  };

  const renderParamControl = (param: ParamSchemaItem) => {
    if (!activeLayer) return null;
    const params = activeLayer.params as unknown as Record<string, unknown>;
    const currentValue = params[param.key];

    switch (param.type) {
      case 'slider': {
        const val = typeof currentValue === 'number' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <div className="settings-control-header">
              <label className="settings-label">{param.label}</label>
              <span className="settings-value-pill">
                {val.toFixed(2)} {param.unit || ''}
              </span>
            </div>
            <input
              type="range"
              min={param.min}
              max={param.max}
              step={param.step}
              value={val}
              className="settings-slider"
              onPointerDown={() => layerStore.beginTransaction()}
              onPointerUp={() => layerStore.commit()}
              onChange={(e) => handleSliderChange(param.key, parseFloat(e.target.value))}
            />
          </div>
        );
      }

      case 'toggle': {
        const checked = typeof currentValue === 'boolean' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group toggle">
            <label className="settings-label">{param.label}</label>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => handleToggleChange(param.key, e.target.checked)}
              className="settings-toggle"
            />
          </div>
        );
      }

      case 'select': {
        const selected = typeof currentValue === 'string' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <select
              value={selected}
              onChange={(e) => handleSelectChange(param.key, e.target.value)}
              className="settings-select"
            >
              {param.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        );
      }

      case 'color': {
        const colorVal = typeof currentValue === 'string' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <div className="color-picker-wrap">
              <input
                type="color"
                value={colorVal}
                onChange={(e) => handleColorChange(param.key, e.target.value)}
                className="settings-color-input"
              />
              <span className="color-hex-text">{colorVal.toUpperCase()}</span>
            </div>
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <aside className="settings-panel">
      <div className="settings-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Sliders size={14} style={{ color: 'var(--accent)' }} />
          <span>Properties</span>
        </div>
      </div>

      <div className="settings-content">
        {/* Project Blend Space Setting */}
        <div className="settings-section">
          <label className="settings-section-title">Compositor Color Space</label>
          <div className="blend-space-toggle">
            <button
              className={`blend-space-btn ${blendSpace === 'perceptual' ? 'active' : ''}`}
              onClick={() => layerStore.setBlendSpace('perceptual')}
              title="Perceptual: encodes to sRGB before blending (matches Photoshop)"
            >
              Perceptual (sRGB)
            </button>
            <button
              className={`blend-space-btn ${blendSpace === 'linear' ? 'active' : ''}`}
              onClick={() => layerStore.setBlendSpace('linear')}
              title="Linear: blends directly in physical linear light"
            >
              Linear
            </button>
          </div>
        </div>

        {/* Selected Layer Properties */}
        {activeLayer ? (
          activeLayer.type === 'image' ? (
            <div className="settings-empty-notice">
              <ImageIcon size={32} className="settings-notice-icon" />
              <div className="settings-notice-title">Background Layer</div>
              <p className="settings-notice-desc">
                Source photo decoded into linear light in <code>SRGB8_ALPHA8</code>.
                Add effect layers from the sidebar to modify exposure or blend colors.
              </p>
            </div>
          ) : effectDef ? (
            <div className="settings-section">
              <div className="effect-meta-header">
                <span className="effect-tag">{effectDef.category}</span>
                <span className="effect-name-title">{effectDef.label}</span>
              </div>
              <p className="effect-description">{effectDef.description}</p>

              <div className="schema-controls-list">
                {effectDef.paramSchema.map(renderParamControl)}
              </div>
            </div>
          ) : (
            <div className="settings-empty-notice">
              <p>Unknown effect definition</p>
            </div>
          )
        ) : (
          <div className="settings-empty-notice">
            <Sparkles size={32} className="settings-notice-icon" />
            <div className="settings-notice-title">No Layer Selected</div>
            <p className="settings-notice-desc">
              Select a layer from the Layers panel to adjust its properties and schema parameters.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
