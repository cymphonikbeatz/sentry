import React from 'react';
import { useLayerStore, layerStore } from '../layers/store';
import { getEffect, ParamSchemaItem } from '../effects/registry';
import { Sliders, Image as ImageIcon, Sparkles } from 'lucide-react';
import { compositor } from '../layers/compositor';
import { createTextureFromSource } from '../gl';
import { LineSegment } from '../layers/types';

import { formatSliderDisplayValue } from './format';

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
              <span className="settings-value-badge">
                {formatSliderDisplayValue(param, val)}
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

      case 'line': {
        const line =
          typeof currentValue === 'object' && currentValue !== null
            ? (currentValue as LineSegment)
            : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
              P1: ({line.x1.toFixed(2)}, {line.y1.toFixed(2)}) → P2: ({line.x2.toFixed(2)}, {line.y2.toFixed(2)})
            </div>
            <div style={{ fontSize: '10.5px', color: 'var(--accent)', marginTop: '4px' }}>
              Drag circles directly on the canvas to place streak.
            </div>
          </div>
        );
      }

      case 'image': {
        const assetName = typeof currentValue === 'string' ? currentValue : null;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
              <input
                type="file"
                id={`file-input-${param.key}`}
                accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file || !activeLayer) return;
                  try {
                    const bitmap = await createImageBitmap(file, {
                      imageOrientation: 'from-image',
                      colorSpaceConversion: 'none',
                      premultiplyAlpha: 'none',
                    });
                    const canvas = document.querySelector('canvas.gl-canvas') as HTMLCanvasElement;
                    const gl = canvas?.getContext('webgl2');
                    if (gl) {
                      const tex = createTextureFromSource(gl, bitmap, {
                        internalFormat: gl.SRGB8_ALPHA8,
                        generateMipmaps: true,
                        filter: 'linear',
                      });
                      compositor.setImageLayerTexture(activeLayer.id, tex.texture, bitmap.width, bitmap.height, file);
                    }
                    bitmap.close();
                    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
                    layerStore.updateParams(activeLayer.id, {
                      ...currentParams,
                      [param.key]: file.name,
                    } as any);
                  } catch (err) {
                    console.error('Failed to load secondary photo:', err);
                  }
                }}
              />
              <button
                className="secondary-btn"
                style={{ padding: '6px 12px', fontSize: '11.5px', width: '100%', justifyContent: 'center' }}
                onClick={() => document.getElementById(`file-input-${param.key}`)?.click()}
              >
                <ImageIcon size={13} style={{ color: 'var(--accent)' }} />
                <span>{assetName ? `Replace: ${assetName}` : 'Choose Secondary Photo...'}</span>
              </button>
              {assetName && (
                <div style={{ fontSize: '10.5px', color: '#10b981' }}>
                  ✓ Texture loaded in linear SRGB8_ALPHA8
                </div>
              )}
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
          <label className="settings-section-title">Layer Blend Space</label>
          <div className="settings-section-desc">
            Defines blend mode equation space (Perceptual sRGB vs. Linear Light)
          </div>
          <div className="blend-space-toggle">
            <button
              type="button"
              className={`blend-space-btn ${blendSpace === 'perceptual' ? 'active' : ''}`}
              onClick={() => layerStore.setBlendSpace('perceptual')}
              title="Perceptual: encodes to sRGB before blending (matches Photoshop)"
            >
              Perceptual (sRGB)
            </button>
            <button
              type="button"
              className={`blend-space-btn ${blendSpace === 'linear' ? 'active' : ''}`}
              onClick={() => layerStore.setBlendSpace('linear')}
              title="Linear: blends directly in physical linear light"
            >
              Linear (Physical)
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
