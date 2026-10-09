import React from 'react';
import {
  SquareDot,
  Brush,
  RotateCcw,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  UploadCloud,
} from 'lucide-react';
import { Layer } from '../layers/types';
import { layerStore, useEditingMaskLayerId, useMaskBrushSettings } from '../layers/store';
import { compositor } from '../layers/compositor';
import { createEmptyMask, createMaskFromRgba } from '../layers/mask';

export interface LayerMaskSettingsProps {
  layer: Layer;
}

export const LayerMaskSettings: React.FC<LayerMaskSettingsProps> = ({ layer }) => {
  const editingMaskLayerId = useEditingMaskLayerId();
  const brushSettings = useMaskBrushSettings();
  const isEditingMask = Boolean(layer && editingMaskLayerId === layer.id);

  return (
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
        {layer.mask && (
          <span className="settings-value-badge" style={{ fontSize: '10px' }}>
            {isEditingMask
              ? 'Painting Mode'
              : layer.mask.enabled
              ? layer.mask.inverted
                ? 'Inverted'
                : 'Active'
              : 'Disabled'}
          </span>
        )}
      </div>

      {!layer.mask ? (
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
              layerStore.setLayerMask(layer.id, mask);
              layerStore.setEditingMaskLayerId(layer.id);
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
                layerStore.setEditingMaskLayerId(isEditingMask ? null : layer.id)
              }
              title={isEditingMask ? 'Stop Painting' : 'Paint on Mask (B)'}
              data-testid="settings-mask-paint-toggle"
            >
              <Brush size={12} />
              <span>{isEditingMask ? 'Painting...' : 'Paint Brush'}</span>
            </button>

            <button
              type="button"
              className={`secondary-btn ${layer.mask.isolated ? 'active' : ''}`}
              style={{
                fontSize: '11px',
                justifyContent: 'center',
                backgroundColor: layer.mask.isolated ? '#f59e0b' : undefined,
                color: layer.mask.isolated ? '#ffffff' : undefined,
              }}
              onClick={() => layerStore.toggleLayerMaskIsolated(layer.id)}
              title="View mask directly in black and white on canvas (Alt/Option-click thumbnail)"
              data-testid="settings-mask-isolate-btn"
            >
              <SquareDot size={12} />
              <span>{layer.mask.isolated ? 'Mask View On' : 'Isolate Mask'}</span>
            </button>

            <button
              type="button"
              className="secondary-btn"
              style={{ fontSize: '11px', justifyContent: 'center' }}
              onClick={() => layerStore.toggleLayerMaskInverted(layer.id)}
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
              onClick={() => layerStore.toggleLayerMaskEnabled(layer.id)}
              title={layer.mask.enabled ? 'Disable mask (Shift-click)' : 'Enable mask (Shift-click)'}
              data-testid="settings-mask-enable-toggle"
            >
              {layer.mask.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
              <span>{layer.mask.enabled ? 'Enabled' : 'Disabled'}</span>
            </button>

            <button
              type="button"
              className="secondary-btn"
              style={{ fontSize: '11px', justifyContent: 'center' }}
              onClick={() => layerStore.applyLayerMask(layer.id)}
              title="Permanently apply mask to layer"
              data-testid="settings-mask-apply-btn"
            >
              <span>Apply Mask</span>
            </button>

            <button
              type="button"
              className="secondary-btn"
              style={{ fontSize: '11px', justifyContent: 'center', color: '#f87171' }}
              onClick={() => layerStore.removeLayerMask(layer.id)}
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
                  {Math.round((layer.mask.density ?? 1.0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={Math.round((layer.mask.density ?? 1.0) * 100)}
                className="settings-slider"
                onPointerDown={() => layerStore.beginTransaction()}
                onPointerUp={() => layerStore.commit()}
                onChange={(e) =>
                  layerStore.setLayerMaskDensity(layer.id, parseFloat(e.target.value) / 100)
                }
                title="Modulates opacity of masked areas without destroying mask data"
              />
            </div>

            <div className="settings-control-group">
              <div className="settings-control-header">
                <label className="settings-label">Feather</label>
                <span className="settings-value-badge">
                  {(layer.mask.feather ?? 0).toFixed(1)}px
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="50"
                step="0.5"
                value={layer.mask.feather ?? 0}
                className="settings-slider"
                onPointerDown={() => layerStore.beginTransaction()}
                onPointerUp={() => layerStore.commit()}
                onChange={(e) =>
                  layerStore.setLayerMaskFeather(layer.id, parseFloat(e.target.value))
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
              id={`mask-file-input-${layer.id}`}
              accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file || !layer) return;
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
                    layerStore.setLayerMask(layer.id, newMask);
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
                document.getElementById(`mask-file-input-${layer.id}`)?.click()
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
  );
};

export default LayerMaskSettings;
