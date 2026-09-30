import React, { useEffect, useState } from 'react';
import {
  FolderOpen,
  Undo2,
  Redo2,
  Download,
  Image as ImageIcon,
  FlaskConical,
  Flame,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useLayerStore, layerStore } from '../layers/store';
import { runGpuSelfTest, GpuSelfTestReport } from '../gl/selfTest';

import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  PanelLeft,
  Layers as LayersIcon,
  Sliders,
} from 'lucide-react';

interface TopBarProps {
  onOpenImage: () => void;
  onAddImageLayer?: () => void;
  imageLoaded: boolean;
  imageDimensions?: { width: number; height: number };
  getGlContext: () => WebGL2RenderingContext | null;
  zoomPercent?: number;
  isFit?: boolean;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onZoomFit?: () => void;
  showSidebar?: boolean;
  showLayers?: boolean;
  showSettings?: boolean;
  onToggleSidebar?: () => void;
  onToggleLayers?: () => void;
  onToggleSettings?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenImage,
  onAddImageLayer,
  imageLoaded,
  imageDimensions,
  getGlContext,
  zoomPercent = 100,
  isFit = true,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  showSidebar = true,
  showLayers = true,
  showSettings = true,
  onToggleSidebar,
  onToggleLayers,
  onToggleSettings,
}) => {
  const canUndo = useLayerStore(() => layerStore.canUndo);
  const canRedo = useLayerStore(() => layerStore.canRedo);

  const [selfTestReport, setSelfTestReport] = useState<GpuSelfTestReport | null>(null);
  const [isRunningTest, setIsRunningTest] = useState(false);
  const [contextLossTesting, setContextLossTesting] = useState(false);

  // Global Keyboard Shortcuts (Cmd+Z / Ctrl+Z and Shift+Cmd+Z / Shift+Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      if (!isCmdOrCtrl) return;

      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (layerStore.canRedo) layerStore.redo();
        } else {
          if (layerStore.canUndo) layerStore.undo();
        }
      } else if (e.key === 'y' || e.key === 'Y') {
        e.preventDefault();
        if (layerStore.canRedo) layerStore.redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Run GPU Self-Test
  const handleRunSelfTest = async () => {
    const gl = getGlContext();
    if (!gl) {
      alert('WebGL2 context is not active');
      return;
    }

    setIsRunningTest(true);
    try {
      const report = await runGpuSelfTest(gl);
      setSelfTestReport(report);
    } catch (err) {
      console.error('Self-test failed:', err);
    } finally {
      setIsRunningTest(false);
    }
  };

  // Dev-only Context Loss Simulation using WEBGL_lose_context
  const handleSimulateContextLoss = () => {
    const gl = getGlContext();
    if (!gl) return;

    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) {
      alert('WEBGL_lose_context extension not supported on this device/driver');
      return;
    }

    setContextLossTesting(true);
    ext.loseContext();

    setTimeout(() => {
      ext.restoreContext();
      setContextLossTesting(false);
    }, 1200);
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <div className="brand-icon">S</div>
          <span>Sentry</span>
          <span className="brand-tag">Phase 4</span>
        </div>

        <div className="topbar-actions">
          <button
            className="topbar-btn primary"
            onClick={onOpenImage}
            title="Open Image (Rust Native Reader)"
          >
            <FolderOpen size={14} />
            <span>Open Image</span>
          </button>

          {imageLoaded && onAddImageLayer && (
            <button
              className="topbar-btn"
              onClick={onAddImageLayer}
              title="Add Image Layer (Overlay / Secondary Photo)"
              data-testid="topbar-add-image-layer"
            >
              <ImageIcon size={14} style={{ color: 'var(--accent)' }} />
              <span>+ Image Layer</span>
            </button>
          )}

          <button
            className="topbar-btn"
            disabled={!canUndo}
            onClick={() => layerStore.undo()}
            title="Undo (Cmd/Ctrl+Z)"
            aria-disabled={!canUndo}
          >
            <Undo2 size={14} />
          </button>

          <button
            className="topbar-btn"
            disabled={!canRedo}
            onClick={() => layerStore.redo()}
            title="Redo (Shift+Cmd/Ctrl+Z)"
            aria-disabled={!canRedo}
          >
            <Redo2 size={14} />
          </button>
        </div>
      </div>

      <div className="topbar-center">
        {imageLoaded && imageDimensions ? (
          <div className="image-status-badge">
            <span className="dot" />
            <ImageIcon size={12} />
            <span>
              {imageDimensions.width} × {imageDimensions.height} px
            </span>
          </div>
        ) : (
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            No image loaded — open an image to begin
          </span>
        )}

        {/* Canvas Zoom Controls (Priority 2 Item 10) */}
        {imageLoaded && (
          <div className="canvas-zoom-controls">
            <button
              className="zoom-btn"
              onClick={onZoomOut}
              title="Zoom Out (Cmd/Ctrl + -)"
            >
              <ZoomOut size={13} />
            </button>

            <span className="zoom-readout" title="Canvas Zoom Percentage">
              {zoomPercent}%{isFit ? ' (Fit)' : ''}
            </span>

            <button
              className="zoom-btn"
              onClick={onZoomIn}
              title="Zoom In (Cmd/Ctrl + +)"
            >
              <ZoomIn size={13} />
            </button>

            <button
              className={`zoom-btn fit-btn ${isFit ? 'active' : ''}`}
              onClick={onZoomFit}
              title="Fit to Window (Cmd/Ctrl + 0)"
            >
              <Maximize2 size={12} />
              <span>Fit</span>
            </button>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {/* Panel Visibility Toggles (Priority 2 Item 5) */}
        <div className="panel-toggles-group">
          <button
            className={`panel-toggle-btn ${showSidebar ? 'active' : ''}`}
            onClick={onToggleSidebar}
            title={`${showSidebar ? 'Hide' : 'Show'} Effects & Presets Sidebar`}
          >
            <PanelLeft size={13} />
            <span>Sidebar</span>
          </button>

          <button
            className={`panel-toggle-btn ${showLayers ? 'active' : ''}`}
            onClick={onToggleLayers}
            title={`${showLayers ? 'Hide' : 'Show'} Layers Panel`}
          >
            <LayersIcon size={13} />
            <span>Layers</span>
          </button>

          <button
            className={`panel-toggle-btn ${showSettings ? 'active' : ''}`}
            onClick={onToggleSettings}
            title={`${showSettings ? 'Hide' : 'Show'} Settings Inspector`}
          >
            <Sliders size={13} />
            <span>Settings</span>
          </button>
        </div>

        {/* Dev Tools: GPU Self-Test & Context Loss Simulation (DEV ONLY) */}
        {import.meta.env.DEV && (
          <div className="dev-tools-group">
            <button
              className="topbar-btn dev-btn"
              onClick={handleRunSelfTest}
              disabled={isRunningTest}
              title="GPU Self-Test: verifies all 6 blend modes against TypeScript reference math"
            >
              <FlaskConical size={13} style={{ color: 'var(--accent)' }} />
              <span>{isRunningTest ? 'Testing...' : 'Self-Test'}</span>
            </button>

            <button
              className="topbar-btn dev-btn"
              onClick={handleSimulateContextLoss}
              disabled={contextLossTesting}
              title="Simulate WebGL Context Loss & Recovery"
            >
              <Flame size={13} style={{ color: '#f59e0b' }} />
              <span>{contextLossTesting ? 'Losing...' : 'Test Loss'}</span>
            </button>
          </div>
        )}

        <button
          className="topbar-btn"
          disabled
          title="Export Image (Phase 9)"
          aria-disabled="true"
        >
          <Download size={14} />
          <span>Export</span>
        </button>
      </div>

      {/* GPU Self-Test Modal Report */}
      {selfTestReport && (
        <div className="self-test-modal-overlay" onClick={() => setSelfTestReport(null)}>
          <div className="self-test-modal" onClick={(e) => e.stopPropagation()}>
            <div className="self-test-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {selfTestReport.passed ? (
                  <CheckCircle2 size={18} style={{ color: '#10b981' }} />
                ) : (
                  <XCircle size={18} style={{ color: '#ef4444' }} />
                )}
                <h3>GPU Blend Engine Self-Test Report</h3>
              </div>
              <button
                className="modal-close-btn"
                onClick={() => setSelfTestReport(null)}
              >
                ×
              </button>
            </div>

            <div className="self-test-summary">
              <div>
                <strong>Overall Status:</strong>{' '}
                <span style={{ color: selfTestReport.passed ? '#10b981' : '#ef4444' }}>
                  {selfTestReport.passed ? 'PASSED' : 'FAILED'}
                </span>
              </div>
              <div>
                <strong>Max Absolute Error:</strong>{' '}
                {(selfTestReport.maxOverallError * 255).toFixed(4)} / 255{' '}
                <span style={{ color: 'var(--text-muted)' }}>(Target: ≤ 1.000 / 255)</span>
              </div>
              <div>
                <strong>Execution Duration:</strong> {selfTestReport.durationMs} ms
              </div>
            </div>

            <table className="self-test-table">
              <thead>
                <tr>
                  <th>Blend Mode</th>
                  <th>Max Error</th>
                  <th>Samples</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {selfTestReport.results.map((res) => (
                  <tr key={res.blendMode}>
                    <td><strong>{res.blendMode}</strong></td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {(res.maxError * 255).toFixed(4)} / 255
                    </td>
                    <td>{res.sampleCount}</td>
                    <td style={{ color: res.passed ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                      {res.passed ? 'PASS' : 'FAIL'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="self-test-footer">
              <button className="primary-btn" onClick={() => setSelfTestReport(null)}>
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
