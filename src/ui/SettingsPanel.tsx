import React, { useState, useRef, useEffect } from 'react';
import './SettingsPanel.css';
import { useLayerStore, layerStore } from '../layers/store';
import { getEffect, SliderParamSchema } from '../effects/registry';
import { Sliders, Image as ImageIcon, Sparkles, RotateCcw } from 'lucide-react';
import { ControlRenderer } from './ControlRenderer';
import { LayerMaskSettings } from './LayerMaskSettings';
import { CurvesSettings } from '../effects/tone/CurvesSettings';
import { VignetteSettings } from '../effects/light/VignetteSettings';
import { getDecimalPlaces, roundToStep } from './numericHelpers';

// Re-exports for backward compatibility
export { CoordinatePad2D } from './CoordinatePad2D';
export { CurvesEditor } from '../effects/tone/CurvesSettings';
export { LayerMaskSettings } from './LayerMaskSettings';
export { ControlRenderer } from './ControlRenderer';
export { getDecimalPlaces, roundToStep } from './numericHelpers';

export interface NumericSliderControlProps {
  param: SliderParamSchema;
  value: number;
  onChange: (val: number) => void;
  onReset?: () => void;
}

export const NumericSliderControl: React.FC<NumericSliderControlProps> = ({
  param,
  value,
  onChange,
  onReset,
}) => {
  const decimals = getDecimalPlaces(param.step);
  const [draftValue, setDraftValue] = useState<string>(value.toFixed(decimals));
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const isWheelActiveRef = useRef<boolean>(false);
  const wheelTimeoutRef = useRef<any>(null);

  useEffect(() => {
    if (!isFocused) setDraftValue(value.toFixed(decimals));
  }, [value, decimals, isFocused]);

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
    if (Math.abs(delta) < 0.2) return;
    e.preventDefault();

    const range = param.max - param.min;
    const step = param.step || 0.01;
    const change = (delta / 250) * range;
    const clamped = Math.max(param.min, Math.min(param.max, roundToStep(value + change, step)));

    if (!isWheelActiveRef.current) {
      isWheelActiveRef.current = true;
      layerStore.beginTransaction();
    }
    if (wheelTimeoutRef.current) clearTimeout(wheelTimeoutRef.current);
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

  const handleDoubleClickReset = () => {
    layerStore.beginTransaction();
    if (onReset) onReset();
    else onChange(param.default);
    layerStore.commit();
  };

  return (
    <div key={param.key} className="settings-control-group" onWheel={handleWheel}>
      <div className="settings-control-header">
        <label className="settings-label" onDoubleClick={handleDoubleClickReset}>
          {param.label}
        </label>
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
        onDoubleClick={handleDoubleClickReset}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        data-testid={`param-slider-${param.key}`}
      />
    </div>
  );
};

const CUSTOM_WIDGETS: Record<string, React.ComponentType<any>> = {
  curves: CurvesSettings,
  vignette: VignetteSettings,
};

export const SettingsPanel: React.FC = () => {
  const activeLayerId = useLayerStore((s) => s.activeLayerId);
  const layers = useLayerStore((s) => s.layers);
  const blendSpace = useLayerStore((s) => s.blendSpace);

  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const effectDef = activeLayer?.effectId ? getEffect(activeLayer.effectId) : undefined;

  const handleParamChange = (key: string, value: any) => {
    if (!activeLayer) return;
    const currentParams = activeLayer.params as unknown as Record<string, unknown>;
    layerStore.updateParams(activeLayer.id, { ...currentParams, [key]: value } as any);
  };

  const handleResetEffect = () => {
    if (!activeLayer || !effectDef) return;
    layerStore.beginTransaction();
    layerStore.updateParams(activeLayer.id, { ...effectDef.defaultParams } as any);
    layerStore.commit();
  };

  const handleResetParam = (key: string) => {
    if (!activeLayer || !effectDef) return;
    const defaultVal = (effectDef.defaultParams as Record<string, any>)[key];
    if (defaultVal !== undefined) {
      layerStore.beginTransaction();
      handleParamChange(key, defaultVal);
      layerStore.commit();
    }
  };

  const CustomWidget =
    effectDef?.customSettingsComponent ||
    (effectDef ? CUSTOM_WIDGETS[effectDef.id] : undefined);

  return (
    <aside className="settings-panel">
      <div className="settings-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Sliders size={14} style={{ color: 'var(--accent)' }} />
          <span>Properties</span>
        </div>
      </div>

      <div className="settings-content">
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

                {CustomWidget && (
                  <CustomWidget
                    layer={activeLayer}
                    params={activeLayer.params}
                    onChange={(newParams: any) => layerStore.updateParams(activeLayer.id, newParams)}
                  />
                )}

                <div className="schema-controls-list">
                  <ControlRenderer
                    schema={effectDef.paramSchema}
                    params={activeLayer.params as any}
                    onChange={handleParamChange}
                    onResetParam={handleResetParam}
                    layerId={activeLayer.id}
                  />
                </div>
              </div>
            ) : (
              <div className="settings-empty-notice">
                <p>Unknown effect definition</p>
              </div>
            )}

            <LayerMaskSettings layer={activeLayer} />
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

export default SettingsPanel;
