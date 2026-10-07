import React, { useState, useRef, useEffect, useMemo } from 'react';
import './SettingsPanel.css';
import { useLayerStore, layerStore, useEditingMaskLayerId, useMaskBrushSettings } from '../layers/store';
import { getEffect, ParamSchemaItem, SliderParamSchema } from '../effects/registry';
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
import { CurvesParams, CurvePoint, LineSegment } from '../layers/types';
import { createMonotonicSpline } from '../effects/tone/curves';
import { createEmptyMask, createMaskFromRgba } from '../layers/mask';


function getDecimalPlaces(step: number): number {
  const str = step.toString();
  const dot = str.indexOf('.');
  return dot === -1 ? 0 : str.length - dot - 1;
}

function roundToStep(val: number, step: number): number {
  const inv = 1 / step;
  return Math.round(val * inv) / inv;
}

interface NumericSliderControlProps {
  param: SliderParamSchema;
  value: number;
  onChange: (val: number) => void;
}

export const NumericSliderControl: React.FC<NumericSliderControlProps> = ({
  param,
  value,
  onChange,
}) => {
  const decimals = getDecimalPlaces(param.step);
  const [draftValue, setDraftValue] = useState<string>(value.toFixed(decimals));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  const isWheelActiveRef = useRef<boolean>(false);
  const wheelTimeoutRef = useRef<any>(null);

  useEffect(() => {
    if (!isFocused) {
      setDraftValue(value.toFixed(decimals));
    }
  }, [value, decimals, isFocused]);

  const handleWheel = (e: React.WheelEvent) => {
    // Intercept trackpad gestures over slider control
    e.stopPropagation();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
    if (Math.abs(delta) < 0.2) return;
    e.preventDefault();

    const range = param.max - param.min;
    const step = param.step || 0.01;
    // Two-finger scrub: moving ~250px across covers full range
    const change = (delta / 250) * range;
    const rawNew = value + change;
    const clamped = Math.max(param.min, Math.min(param.max, roundToStep(rawNew, step)));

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

    onChange(clamped);
  };

  const handleCommitTyped = (str: string) => {
    const parsed = parseFloat(str);
    if (isNaN(parsed)) {
      setDraftValue(value.toFixed(decimals));
    } else {
      const clamped = Math.max(param.min, Math.min(param.max, roundToStep(parsed, param.step)));
      setDraftValue(clamped.toFixed(decimals));
      layerStore.beginTransaction();
      onChange(clamped);
      layerStore.commit();
    }
  };

  return (
    <div key={param.key} className="settings-control-group" onWheel={handleWheel}>
      <div className="settings-control-header">
        <label className="settings-label">{param.label}</label>
        <div className="settings-numeric-input-wrapper">
          <input
            type="text"
            inputMode="decimal"
            className="settings-numeric-input"
            value={isFocused ? draftValue : value.toFixed(decimals)}
            onFocus={() => {
              setIsFocused(true);
              setDraftValue(value.toFixed(decimals));
            }}
            onChange={(e) => {
              setDraftValue(e.target.value);
              const parsed = parseFloat(e.target.value);
              if (!isNaN(parsed) && parsed >= param.min && parsed <= param.max) {
                onChange(roundToStep(parsed, param.step));
              }
            }}
            onBlur={() => {
              setIsFocused(false);
              handleCommitTyped(draftValue);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLElement).blur();
              } else if (e.key === 'Escape') {
                setIsFocused(false);
                setDraftValue(value.toFixed(decimals));
                (e.target as HTMLElement).blur();
              }
            }}
            data-testid={`param-input-${param.key}`}
            title={`Direct numeric input (min: ${param.min}, max: ${param.max}, step: ${param.step})`}
          />
          {param.unit && <span className="settings-numeric-unit">{param.unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        className="settings-slider"
        onPointerDown={() => layerStore.beginTransaction()}
        onPointerUp={() => layerStore.commit()}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        data-testid={`param-slider-${param.key}`}
      />
    </div>
  );
};

interface CoordinatePad2DProps {
  centerX: number;
  centerY: number;
  onChange: (cx: number, cy: number) => void;
}

export const CoordinatePad2D: React.FC<CoordinatePad2DProps> = ({ centerX, centerY, onChange }) => {
  const padRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);

  const updateFromPointer = (e: React.PointerEvent) => {
    if (!padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    onChange(parseFloat(nx.toFixed(2)), parseFloat(ny.toFixed(2)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    isDraggingRef.current = true;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    layerStore.beginTransaction();
    updateFromPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDraggingRef.current) {
      updateFromPointer(e);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {}
      layerStore.commit();
    }
  };

  return (
    <div className="coordinate-pad-container">
      <div className="coordinate-pad-header">
        <label className="settings-label">Vignette Center (X/Y)</label>
        <span className="settings-value-badge">
          ({centerX.toFixed(2)}, {centerY.toFixed(2)})
        </span>
      </div>
      <div
        ref={padRef}
        className="coordinate-pad-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        data-testid="vignette-coordinate-pad"
        title="Click and drag to reposition the vignette center"
      >
        <div className="coordinate-pad-grid-x" />
        <div className="coordinate-pad-grid-y" />
        <div
          className="coordinate-pad-pin"
          style={{
            left: `${centerX * 100}%`,
            top: `${(1 - centerY) * 100}%`,
          }}
        />
      </div>
    </div>
  );
};

interface CurvesEditorProps {
  params: CurvesParams;
  onChange: (params: CurvesParams) => void;
}

type CurvesChannel = 'master' | 'red' | 'green' | 'blue';

export const CurvesEditor: React.FC<CurvesEditorProps> = ({ params, onChange }) => {
  const [channel, setChannel] = useState<CurvesChannel>('master');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingIdxRef = useRef<number | null>(null);

  const points = params[channel] || [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];

  const channelConfig: Record<CurvesChannel, { label: string; color: string }> = {
    master: { label: 'RGB', color: '#edf2f7' },
    red: { label: 'Red', color: '#ef4444' },
    green: { label: 'Green', color: '#22c55e' },
    blue: { label: 'Blue', color: '#3b82f6' },
  };

  const activeColor = channelConfig[channel].color;

  const spline = useMemo(() => createMonotonicSpline(points), [points]);

  const pathData = useMemo(() => {
    const segments: string[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      const y = Math.max(0, Math.min(1, spline(x)));
      const px = x * 200;
      const py = 200 - y * 200;
      if (i === 0) segments.push(`M ${px.toFixed(1)} ${py.toFixed(1)}`);
      else segments.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    return segments.join(' ');
  }, [spline]);

  const commitPoints = (nextPoints: readonly CurvePoint[]) => {
    const sorted = [...nextPoints].sort((a, b) => a.x - b.x);
    onChange({
      ...params,
      [channel]: sorted,
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));

    const thresholdNorm = 14 / rect.width;
    let foundIdx = -1;
    let minDist = Infinity;
    points.forEach((p, idx) => {
      const d = Math.hypot(p.x - nx, p.y - ny);
      if (d < thresholdNorm && d < minDist) {
        minDist = d;
        foundIdx = idx;
      }
    });

    if (foundIdx !== -1) {
      setSelectedIdx(foundIdx);
      draggingIdxRef.current = foundIdx;
    } else {
      const newPoint: CurvePoint = {
        x: parseFloat(nx.toFixed(3)),
        y: parseFloat(ny.toFixed(3)),
      };
      const next = [...points, newPoint].sort((a, b) => a.x - b.x);
      const newIdx = next.findIndex((p) => p === newPoint);
      setSelectedIdx(newIdx);
      draggingIdxRef.current = newIdx;
      commitPoints(next);
    }

    layerStore.beginTransaction();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const dragIdx = draggingIdxRef.current;
    if (dragIdx === null || !svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    let nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    let ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));

    const next = [...points];

    if (dragIdx === 0 && next[0].x === 0) {
      nx = 0;
    } else if (dragIdx === points.length - 1 && next[points.length - 1].x === 1) {
      nx = 1;
    } else {
      const prevX = next[dragIdx - 1]?.x ?? 0;
      const nextX = next[dragIdx + 1]?.x ?? 1;
      nx = Math.max(prevX + 0.01, Math.min(nextX - 0.01, nx));
    }

    next[dragIdx] = {
      x: parseFloat(nx.toFixed(3)),
      y: parseFloat(ny.toFixed(3)),
    };

    commitPoints(next);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggingIdxRef.current !== null) {
      draggingIdxRef.current = null;
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {}
      layerStore.commit();
    }
  };

  const handlePointDoubleClick = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx === 0 || idx === points.length - 1) return;
    const next = points.filter((_, i) => i !== idx);
    setSelectedIdx(null);
    commitPoints(next);
  };

  const handleResetChannel = () => {
    setSelectedIdx(null);
    commitPoints([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
  };

  const selectedPoint = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;

  return (
    <div className="curves-editor-container" data-testid="curves-editor">
      <div className="curves-channel-bar">
        {(Object.keys(channelConfig) as CurvesChannel[]).map((ch) => (
          <button
            key={ch}
            type="button"
            className={`curves-channel-btn ${channel === ch ? 'active' : ''}`}
            style={{ color: channel === ch ? channelConfig[ch].color : 'var(--text-secondary)' }}
            onClick={() => {
              setChannel(ch);
              setSelectedIdx(null);
            }}
            data-testid={`curves-channel-${ch}`}
          >
            {channelConfig[ch].label}
          </button>
        ))}
      </div>

      <div className="curves-canvas-wrap">
        <svg
          ref={svgRef}
          viewBox="0 0 200 200"
          className="curves-svg"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          data-testid="curves-svg"
        >
          {/* Grid lines (25%, 50%, 75%) */}
          <line x1="50" y1="0" x2="50" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="100" y1="0" x2="100" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="150" y1="0" x2="150" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="50" x2="200" y2="50" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="100" x2="200" y2="100" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="150" x2="200" y2="150" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />

          {/* Identity Diagonal Reference */}
          <line x1="0" y1="200" x2="200" y2="0" stroke="var(--border-elevated)" strokeWidth="1" strokeDasharray="3 3" />

          {/* Spline Path */}
          <path d={pathData} fill="none" stroke={activeColor} strokeWidth="2" />

          {/* Control Points */}
          {points.map((p, idx) => {
            const cx = p.x * 200;
            const cy = 200 - p.y * 200;
            const isSelected = selectedIdx === idx;
            return (
              <g key={idx} onDoubleClick={(e) => handlePointDoubleClick(idx, e)}>
                {isSelected && (
                  <circle cx={cx} cy={cy} r="7" fill="none" stroke={activeColor} strokeWidth="1.5" opacity="0.6" />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r="4.5"
                  fill={isSelected ? activeColor : 'var(--bg-panel)'}
                  stroke={activeColor}
                  strokeWidth="2"
                  style={{ cursor: idx === 0 || idx === points.length - 1 ? 'ns-resize' : 'move' }}
                  data-testid={`curve-point-${channel}-${idx}`}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="curves-info-row">
        {selectedPoint ? (
          <div className="curves-coords">
            <span className="curves-coord-item">
              <label>In:</label>
              <input
                type="number"
                min="0"
                max="255"
                value={Math.round(selectedPoint.x * 255)}
                disabled={selectedIdx === 0 || selectedIdx === points.length - 1}
                className="curves-coord-input"
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, parseInt(e.target.value) || 0)) / 255;
                  if (selectedIdx === null) return;
                  const next = [...points];
                  next[selectedIdx] = { ...next[selectedIdx], x: val };
                  commitPoints(next);
                }}
                data-testid="curves-input"
              />
            </span>
            <span className="curves-coord-item">
              <label>Out:</label>
              <input
                type="number"
                min="0"
                max="255"
                value={Math.round(selectedPoint.y * 255)}
                className="curves-coord-input"
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, parseInt(e.target.value) || 0)) / 255;
                  if (selectedIdx === null) return;
                  const next = [...points];
                  next[selectedIdx] = { ...next[selectedIdx], y: val };
                  commitPoints(next);
                }}
                data-testid="curves-output"
              />
            </span>
          </div>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>Click curve to add point</span>
        )}

        <button
          type="button"
          className="curves-reset-btn"
          onClick={handleResetChannel}
          title={`Reset ${channelConfig[channel].label} channel`}
          data-testid="curves-reset-channel"
        >
          Reset Channel
        </button>
      </div>
    </div>
  );
};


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

  const handleResetEffect = () => {
    if (!activeLayer || !effectDef) return;
    layerStore.beginTransaction();
    layerStore.updateParams(activeLayer.id, {
      ...effectDef.defaultParams,
    } as any);
    layerStore.commit();
  };

  const renderParamControl = (param: ParamSchemaItem) => {
    if (!activeLayer) return null;
    const params = activeLayer.params as unknown as Record<string, unknown>;
    const currentValue = params[param.key];

    // Hide backgroundBlur if drawBackground is off (avoids dead/confusing control)
    if (param.key === 'backgroundBlur' && !params.drawBackground) {
      return null;
    }

    switch (param.type) {
      case 'slider': {
        const val = typeof currentValue === 'number' ? currentValue : param.default;
        return (
          <NumericSliderControl
            key={param.key}
            param={param}
            value={val}
            onChange={(newVal) => handleSliderChange(param.key, newVal)}
          />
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
                  <div className="effect-meta-title-wrap">
                    <span className="effect-tag">{effectDef.category}</span>
                    <span className="effect-name-title">{effectDef.label}</span>
                  </div>
                  <button
                    type="button"
                    className="effect-reset-btn"
                    onClick={handleResetEffect}
                    title={`Reset ${effectDef.label} parameters to defaults`}
                    data-testid="effect-reset-btn"
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                </div>
                <p className="effect-description">{effectDef.description}</p>

                {activeLayer.effectId === 'vignette' && (
                  <CoordinatePad2D
                    centerX={
                      typeof (activeLayer.params as any).centerX === 'number'
                        ? (activeLayer.params as any).centerX
                        : 0.5
                    }
                    centerY={
                      typeof (activeLayer.params as any).centerY === 'number'
                        ? (activeLayer.params as any).centerY
                        : 0.5
                    }
                    onChange={(cx, cy) => {
                      layerStore.updateParams(activeLayer.id, {
                        ...(activeLayer.params as any),
                        centerX: cx,
                        centerY: cy,
                      });
                    }}
                  />
                )}

                {activeLayer.effectId === 'curves' && (
                  <CurvesEditor
                    params={activeLayer.params as CurvesParams}
                    onChange={(newParams) => {
                      layerStore.updateParams(activeLayer.id, newParams);
                    }}
                  />
                )}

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
                      title={isEditingMask ? 'Stop Painting' : 'Paint on Mask (B)'}
                      data-testid="settings-mask-paint-toggle"
                    >
                      <Brush size={12} />
                      <span>{isEditingMask ? 'Painting...' : 'Paint Brush'}</span>
                    </button>

                    <button
                      type="button"
                      className={`secondary-btn ${activeLayer.mask.isolated ? 'active' : ''}`}
                      style={{
                        fontSize: '11px',
                        justifyContent: 'center',
                        backgroundColor: activeLayer.mask.isolated ? '#f59e0b' : undefined,
                        color: activeLayer.mask.isolated ? '#ffffff' : undefined,
                      }}
                      onClick={() => layerStore.toggleLayerMaskIsolated(activeLayer.id)}
                      title="View mask directly in black and white on canvas (Alt/Option-click thumbnail)"
                      data-testid="settings-mask-isolate-btn"
                    >
                      <SquareDot size={12} />
                      <span>{activeLayer.mask.isolated ? 'Mask View On' : 'Isolate Mask'}</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center' }}
                      onClick={() => layerStore.toggleLayerMaskInverted(activeLayer.id)}
                      title="Invert mask colors (Cmd+I)"
                      data-testid="settings-mask-invert-btn"
                    >
                      <RotateCcw size={12} />
                      <span>Invert (⌘I)</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center' }}
                      onClick={() => layerStore.toggleLayerMaskEnabled(activeLayer.id)}
                      title={activeLayer.mask.enabled ? 'Disable mask (Shift-click)' : 'Enable mask (Shift-click)'}
                      data-testid="settings-mask-enable-toggle"
                    >
                      {activeLayer.mask.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
                      <span>{activeLayer.mask.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '11px', justifyContent: 'center' }}
                      onClick={() => layerStore.applyLayerMask(activeLayer.id)}
                      title="Permanently apply mask to layer"
                      data-testid="settings-mask-apply-btn"
                    >
                      <span>Apply Mask</span>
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

                  {/* Mask Non-Destructive Density & Feathering */}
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
                    <div className="settings-control-group">
                      <div className="settings-control-header">
                        <label className="settings-label">Density</label>
                        <span className="settings-value-badge">
                          {Math.round((activeLayer.mask.density ?? 1.0) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={Math.round((activeLayer.mask.density ?? 1.0) * 100)}
                        className="settings-slider"
                        onPointerDown={() => layerStore.beginTransaction()}
                        onPointerUp={() => layerStore.commit()}
                        onChange={(e) =>
                          layerStore.setLayerMaskDensity(activeLayer.id, parseFloat(e.target.value) / 100)
                        }
                        title="Modulates opacity of masked areas without destroying mask data"
                      />
                    </div>

                    <div className="settings-control-group">
                      <div className="settings-control-header">
                        <label className="settings-label">Feather</label>
                        <span className="settings-value-badge">
                          {(activeLayer.mask.feather ?? 0).toFixed(1)}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="50"
                        step="0.5"
                        value={activeLayer.mask.feather ?? 0}
                        className="settings-slider"
                        onPointerDown={() => layerStore.beginTransaction()}
                        onPointerUp={() => layerStore.commit()}
                        onChange={(e) =>
                          layerStore.setLayerMaskFeather(activeLayer.id, parseFloat(e.target.value))
                        }
                        title="Softens the edges of the mask"
                      />
                    </div>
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
