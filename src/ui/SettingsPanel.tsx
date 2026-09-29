import React from 'react';
import { useLayerStore, layerStore, useEditingMaskLayerId, useMaskBrushSettings } from '../layers/store';
import { getEffect, ParamSchemaItem } from '../effects/registry';
import {
  Sliders,
  Image as ImageIcon,
  Sparkles,
  SquareDot,
  RotateCcw,
  Eye,
  EyeOff,
  Brush,
  UploadCloud,
  Trash2,
  Plus,
} from 'lucide-react';
import { compositor } from '../layers/compositor';
import { createTextureFromSource } from '../gl';
import { LineSegment } from '../layers/types';
import { createEmptyMask, createMaskFromRgba } from '../layers/mask';

import { formatSliderDisplayValue } from './format';

export const SettingsPanel: React.FC = () => {
  const activeLayerId = useLayerStore((s) => s.activeLayerId);
  const layers = useLayerStore((s) => s.layers);
  const blendSpace = useLayerStore((s) => s.blendSpace);
  const editingMaskLayerId = useEditingMaskLayerId();
  const brushSettings = useMaskBrushSettings();

  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const isEditingMask = Boolean(activeLayer && editingMaskLayerId === activeLayer.id);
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
                id={`file-input-${activeLayer.id}-${param.key}`}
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
                onClick={() => document.getElementById(`file-input-${activeLayer.id}-${param.key}`)?.click()}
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
          <>
            {activeLayer.type === 'image' ? (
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
            )}

            {/* Layer Mask Section */}
            <div className="settings-section layer-mask-section">
              <div
                className="settings-section-header-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <SquareDot size={13} style={{ color: 'var(--accent)' }} />
                  <label className="settings-section-title" style={{ margin: 0 }}>
                    Layer Mask
                  </label>
                </div>
                {activeLayer.mask && (
                  <span className="settings-value-badge" style={{ fontSize: '10px' }}>
                    {isEditingMask
                      ? 'Painting Mode'
                      : activeLayer.mask.enabled
                      ? activeLayer.mask.inverted
                        ? 'Inverted'
                        : 'Active'
                      : 'Disabled'}
                  </span>
                )}
              </div>

              {!activeLayer.mask ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                    Mask out or reveal portions of this layer using brush or grayscale image.
                  </p>
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => {
                      const dims = compositor.baseDimensions;
                      const w = dims.width > 0 ? dims.width : 2048;
                      const h = dims.height > 0 ? dims.height : 2048;
                      const mask = createEmptyMask(w, h, 255);
                      layerStore.setLayerMask(activeLayer.id, mask);
                      layerStore.setEditingMaskLayerId(activeLayer.id);
                    }}
                    data-testid="settings-add-mask-btn"
                  >
                    <Plus size={12} />
                    <span>Add Layer Mask</span>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* Actions Toolbar */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <button
                      type="button"
                      className={`secondary-btn ${isEditingMask ? 'active' : ''}`}
                      style={{
                        fontSize: '11px',
                        justifyContent: 'center',
                        backgroundColor: isEditingMask ? 'var(--accent)' : undefined,
                        color: isEditingMask ? '#ffffff' : undefined,
                      }}
                      onClick={() =>
                        layerStore.setEditingMaskLayerId(isEditingMask ? null : activeLayer.id)
                      }
                      title={isEditingMask ? 'Stop Painting' : 'Paint on Mask'}
                      data-testid="settings-mask-paint-toggle"
                    >
                      <Brush size={12} />
                      <span>{isEditingMask ? 'Painting...' : 'Paint Brush'}</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center' }}
                      onClick={() => layerStore.toggleLayerMaskInverted(activeLayer.id)}
                      title="Invert mask colors"
                      data-testid="settings-mask-invert-btn"
                    >
                      <RotateCcw size={12} />
                      <span>Invert Mask</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center' }}
                      onClick={() => layerStore.toggleLayerMaskEnabled(activeLayer.id)}
                      title={activeLayer.mask.enabled ? 'Disable mask' : 'Enable mask'}
                      data-testid="settings-mask-enable-toggle"
                    >
                      {activeLayer.mask.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
                      <span>{activeLayer.mask.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center', color: '#f87171' }}
                      onClick={() => layerStore.removeLayerMask(activeLayer.id)}
                      title="Delete mask"
                      data-testid="settings-mask-delete-btn"
                    >
                      <Trash2 size={12} />
                      <span>Delete</span>
                    </button>
                  </div>

                  {/* Brush Settings */}
                  <div
                    style={{
                      background: 'var(--bg-panel-subtle)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Brush Settings
                    </div>

                    <div className="settings-control-group">
                      <label className="settings-label">Paint Mode (Option/Alt inverts)</label>
                      <div className="blend-space-toggle" style={{ marginTop: '4px' }}>
                        <button
                          type="button"
                          className={`blend-space-btn ${brushSettings.mode === 'hide' ? 'active' : ''}`}
                          onClick={() => layerStore.setBrushSettings({ mode: 'hide' })}
                        >
                          Hide (Black)
                        </button>
                        <button
                          type="button"
                          className={`blend-space-btn ${brushSettings.mode === 'reveal' ? 'active' : ''}`}
                          onClick={() => layerStore.setBrushSettings({ mode: 'reveal' })}
                        >
                          Reveal (White)
                        </button>
                      </div>
                    </div>

                    <div className="settings-control-group">
                      <div className="settings-control-header">
                        <label className="settings-label">Size</label>
                        <span className="settings-value-badge">{brushSettings.size}px</span>
                      </div>
                      <input
                        type="range"
                        min="5"
                        max="500"
                        step="1"
                        value={brushSettings.size}
                        className="settings-slider"
                        onChange={(e) =>
                          layerStore.setBrushSettings({ size: parseInt(e.target.value, 10) })
                        }
                      />
                    </div>

                    <div className="settings-control-group">
                      <div className="settings-control-header">
                        <label className="settings-label">Hardness (Feather)</label>
                        <span className="settings-value-badge">
                          {Math.round(brushSettings.hardness * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={Math.round(brushSettings.hardness * 100)}
                        className="settings-slider"
                        onChange={(e) =>
                          layerStore.setBrushSettings({
                            hardness: parseFloat(e.target.value) / 100,
                          })
                        }
                      />
                    </div>

                    <div className="settings-control-group">
                      <div className="settings-control-header">
                        <label className="settings-label">Flow / Opacity</label>
                        <span className="settings-value-badge">
                          {Math.round(brushSettings.flow * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="5"
                        max="100"
                        step="1"
                        value={Math.round(brushSettings.flow * 100)}
                        className="settings-slider"
                        onChange={(e) =>
                          layerStore.setBrushSettings({
                            flow: parseFloat(e.target.value) / 100,
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Load Image Mask File Input */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <input
                      type="file"
                      id={`mask-file-input-${activeLayer.id}`}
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
                          const offscreen = document.createElement('canvas');
                          const dims = compositor.baseDimensions;
                          const w = dims.width > 0 ? dims.width : bitmap.width;
                          const h = dims.height > 0 ? dims.height : bitmap.height;
                          offscreen.width = w;
                          offscreen.height = h;
                          const ctx = offscreen.getContext('2d');
                          if (ctx) {
                            ctx.drawImage(bitmap, 0, 0, w, h);
                            const imgData = ctx.getImageData(0, 0, w, h);
                            const newMask = createMaskFromRgba(
                              new Uint8Array(imgData.data.buffer),
                              w,
                              h
                            );
                            layerStore.setLayerMask(activeLayer.id, newMask);
                          }
                          bitmap.close();
                        } catch (err) {
                          console.error('Failed to load image mask:', err);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() =>
                        document.getElementById(`mask-file-input-${activeLayer.id}`)?.click()
                      }
                      data-testid="settings-load-image-mask-btn"
                    >
                      <UploadCloud size={13} style={{ color: 'var(--accent)' }} />
                      <span>Load Image Mask (Luminance)...</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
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
