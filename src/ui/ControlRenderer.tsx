import React from 'react';
import { ParamSchemaItem, LineParamSchema } from '../effects/registry';
import { NumericSliderControl } from './SettingsPanel';
import { CoordinatePad2D } from './CoordinatePad2D';
import { LineSegment } from '../layers/types';
import { Image as ImageIcon } from 'lucide-react';
import { compositor } from '../layers/compositor';
import { createTextureFromSource } from '../gl';

export interface ControlRendererProps {
  schema: readonly ParamSchemaItem[];
  params: Record<string, any>;
  onChange: (key: string, value: any) => void;
  onResetParam?: (key: string) => void;
  layerId?: string;
}

export const ControlRenderer: React.FC<ControlRendererProps> = ({
  schema,
  params,
  onChange,
  onResetParam,
  layerId,
}) => {
  const renderControl = (param: ParamSchemaItem) => {
    // 1. Conditional visibility checks
    if (param.visibleIf && !param.visibleIf(params)) {
      return null;
    }
    if (param.dependsOn && params[param.dependsOn.param] !== param.dependsOn.value) {
      return null;
    }
    // Backward compatibility fallback for text backgroundBlur
    if (param.key === 'backgroundBlur' && !param.visibleIf && !param.dependsOn && !params.drawBackground) {
      return null;
    }

    const currentValue = params[param.key];

    switch (param.type) {
      case 'slider': {
        const val = typeof currentValue === 'number' ? currentValue : param.default;
        return (
          <NumericSliderControl
            key={param.key}
            param={param}
            value={val}
            onChange={(newVal) => onChange(param.key, newVal)}
            onReset={onResetParam ? () => onResetParam(param.key) : undefined}
          />
        );
      }

      case 'toggle': {
        const checked = typeof currentValue === 'boolean' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group toggle">
            <label
              className="settings-label"
              onDoubleClick={onResetParam ? () => onResetParam(param.key) : undefined}
            >
              {param.label}
            </label>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => onChange(param.key, e.target.checked)}
              className="settings-toggle"
            />
          </div>
        );
      }

      case 'select': {
        const selected = typeof currentValue === 'string' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <label
              className="settings-label"
              onDoubleClick={onResetParam ? () => onResetParam(param.key) : undefined}
            >
              {param.label}
            </label>
            <select
              value={selected}
              onChange={(e) => onChange(param.key, e.target.value)}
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
            <label
              className="settings-label"
              onDoubleClick={onResetParam ? () => onResetParam(param.key) : undefined}
            >
              {param.label}
            </label>
            <div className="color-picker-wrap">
              <input
                type="color"
                value={colorVal}
                onChange={(e) => onChange(param.key, e.target.value)}
                className="settings-color-input"
              />
              <span className="color-hex-text">{colorVal.toUpperCase()}</span>
            </div>
          </div>
        );
      }

      case 'vec2': {
        const vec =
          typeof currentValue === 'object' && currentValue !== null
            ? currentValue
            : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <CoordinatePad2D
              centerX={typeof vec.x === 'number' ? vec.x : 0.5}
              centerY={typeof vec.y === 'number' ? vec.y : 0.5}
              label={param.label}
              onChange={(cx, cy) => onChange(param.key, { x: cx, y: cy })}
            />
          </div>
        );
      }

      case 'segmented': {
        const selected = typeof currentValue === 'string' ? currentValue : param.default;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <div className="blend-space-toggle" style={{ marginTop: '4px' }}>
              {param.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`blend-space-btn ${selected === opt.value ? 'active' : ''}`}
                  onClick={() => onChange(param.key, opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        );
      }

      case 'group': {
        return (
          <div key={param.key} className="settings-group-header" style={{ marginTop: '12px', marginBottom: '6px' }}>
            <label className="settings-section-title" style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {param.label}
            </label>
            {param.description && (
              <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                {param.description}
              </p>
            )}
          </div>
        );
      }

      case 'line': {
        const line =
          typeof currentValue === 'object' && currentValue !== null
            ? (currentValue as LineSegment)
            : (param as LineParamSchema).default;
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
        const inputId = layerId ? `file-input-${layerId}-${param.key}` : `file-input-${param.key}`;
        return (
          <div key={param.key} className="settings-control-group">
            <label className="settings-label">{param.label}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
              <input
                type="file"
                id={inputId}
                accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file || !layerId) return;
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
                      compositor.setImageLayerTexture(layerId, tex.texture, bitmap.width, bitmap.height, file);
                    }
                    bitmap.close();
                    onChange(param.key, file.name);
                  } catch (err) {
                    console.error('Failed to load secondary photo:', err);
                  }
                }}
              />
              <button
                className="secondary-btn"
                style={{ padding: '6px 12px', fontSize: '11.5px', width: '100%', justifyContent: 'center' }}
                onClick={() => document.getElementById(inputId)?.click()}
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
    <>
      {schema.map(renderControl)}
    </>
  );
};

export default ControlRenderer;
