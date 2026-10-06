import { useState, useRef, useCallback, useEffect } from 'react';
import {
  TopBar,
  Sidebar,
  LayersPanel,
  SettingsPanel,
  Canvas,
  CanvasHandle,
  MenuBar,
  Splitter,
  PresetManagerModal,
  ShortcutsModal,
  shortcutManager,
  loadLayout,
  saveLayout,
  clearLayout,
  clampPanelWidth,
  DEFAULT_LAYOUT,
  isEscapeKey,
  isEnterKey,
} from './ui';
import { AlertTriangle } from 'lucide-react';
import { layerStore } from './layers/store';

if (typeof window !== 'undefined') {
  (window as unknown as { __LAYER_STORE__: typeof layerStore }).__LAYER_STORE__ = layerStore;
}

export function App() {
  const canvasRef = useRef<CanvasHandle>(null);

  // Active base image dimensions
  const [imageDimensions, setImageDimensions] = useState<
    { width: number; height: number } | undefined
  >(undefined);

  // File open trigger from TopBar/MenuBar to Canvas
  const [openTrigger, setOpenTrigger] = useState<number>(0);
  const [openImageLayerTrigger, setOpenImageLayerTrigger] = useState<number>(0);

  // Canvas zoom percentage & fit state
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [isFit, setIsFit] = useState<boolean>(true);

  // Load persisted layout configuration (versioned, validated, clamped)
  const initialLayout = useRef(loadLayout());

  // Panel visibility states (Priority 2 Item 5 & Phase 6.5b Item B)
  const [showSidebar, setShowSidebar] = useState<boolean>(initialLayout.current.showSidebar);
  const [showLayers, setShowLayers] = useState<boolean>(initialLayout.current.showLayers);
  const [showSettings, setShowSettings] = useState<boolean>(initialLayout.current.showSettings);

  // Resizable Panel Widths (Priority 2 Item 9 & Phase 6.5b Item B)
  const [sidebarWidth, setSidebarWidth] = useState<number>(initialLayout.current.sidebarWidth);
  const [layersWidth, setLayersWidth] = useState<number>(initialLayout.current.layersWidth);
  const [settingsWidth, setSettingsWidth] = useState<number>(initialLayout.current.settingsWidth);

  // Ref tracking current layout state to prevent stale closures during drag end saves
  const layoutRef = useRef({
    sidebarWidth,
    layersWidth,
    settingsWidth,
    showSidebar,
    showLayers,
    showSettings,
  });
  layoutRef.current = {
    sidebarWidth,
    layersWidth,
    settingsWidth,
    showSidebar,
    showLayers,
    showSettings,
  };

  // Clamp panel widths on window resize and persist if adjusted
  useEffect(() => {
    const handleWindowResize = () => {
      const w = window.innerWidth;
      setSidebarWidth((prev) => {
        const clamped = clampPanelWidth(prev, w);
        if (clamped !== prev) {
          saveLayout({ sidebarWidth: clamped });
        }
        return clamped;
      });
      setLayersWidth((prev) => {
        const clamped = clampPanelWidth(prev, w);
        if (clamped !== prev) {
          saveLayout({ layersWidth: clamped });
        }
        return clamped;
      });
      setSettingsWidth((prev) => {
        const clamped = clampPanelWidth(prev, w);
        if (clamped !== prev) {
          saveLayout({ settingsWidth: clamped });
        }
        return clamped;
      });
    };

    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Modals
  const [isPresetManagerOpen, setIsPresetManagerOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [confirmModalAction, setConfirmModalAction] = useState<'new_project' | 'open_image' | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  // Focus Cancel button when confirmation modal opens
  useEffect(() => {
    if (confirmModalAction) {
      cancelBtnRef.current?.focus();
    }
  }, [confirmModalAction]);

  // Escape key cancels confirmation modal
  useEffect(() => {
    if (!confirmModalAction) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        setConfirmModalAction(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [confirmModalAction]);

  const handleOpenImage = useCallback(() => {
    if (layerStore.hasUnsavedChanges) {
      setConfirmModalAction('open_image');
    } else {
      setOpenTrigger((c) => c + 1);
    }
  }, []);

  const handleAddImageLayer = useCallback(() => {
    setOpenImageLayerTrigger((c) => c + 1);
  }, []);

  const handleNewProject = useCallback(() => {
    if (layerStore.hasUnsavedChanges) {
      setConfirmModalAction('new_project');
    } else {
      layerStore.newProject();
      setImageDimensions(undefined);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // If modal is active, do not execute global application shortcuts
      if (confirmModalAction) return;

      if (shortcutManager.matches(e, 'shortcuts_manager')) {
        e.preventDefault();
        setIsShortcutsOpen(true);
        return;
      }

      if (shortcutManager.matches(e, 'open_image')) {
        e.preventDefault();
        handleOpenImage();
        return;
      }

      if (shortcutManager.matches(e, 'new_project')) {
        e.preventDefault();
        handleNewProject();
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmModalAction, handleOpenImage, handleNewProject]);

  const handleConfirmDiscard = useCallback(() => {
    const action = confirmModalAction;
    setConfirmModalAction(null);
    layerStore.newProject();
    setImageDimensions(undefined);
    if (action === 'open_image') {
      setOpenTrigger((c) => c + 1);
    }
  }, [confirmModalAction]);

  const handleCancelConfirmModal = useCallback(() => {
    setConfirmModalAction(null);
  }, []);

  const getGlContext = useCallback(() => {
    return canvasRef.current?.getGlContext() ?? null;
  }, []);

  const handleZoomIn = useCallback(() => {
    canvasRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    canvasRef.current?.zoomOut();
  }, []);

  const handleZoomFit = useCallback(() => {
    canvasRef.current?.zoomFit();
  }, []);

  const handleZoomChange = useCallback((pct: number, fit: boolean) => {
    setZoomPercent(pct);
    setIsFit(fit);
  }, []);

  // Panel resize callbacks (write ONLY on drag end, clamp on move)
  const handleResizeSidebar = useCallback((deltaPx: number) => {
    setSidebarWidth((w) => clampPanelWidth(w + deltaPx, window.innerWidth));
  }, []);
  const handleResizeSidebarEnd = useCallback(() => {
    saveLayout({ sidebarWidth: layoutRef.current.sidebarWidth });
  }, []);

  const handleResizeLayers = useCallback((deltaPx: number) => {
    setLayersWidth((w) => clampPanelWidth(w - deltaPx, window.innerWidth));
  }, []);
  const handleResizeLayersEnd = useCallback(() => {
    saveLayout({ layersWidth: layoutRef.current.layersWidth });
  }, []);

  const handleResizeSettings = useCallback((deltaPx: number) => {
    setSettingsWidth((w) => clampPanelWidth(w - deltaPx, window.innerWidth));
  }, []);
  const handleResizeSettingsEnd = useCallback(() => {
    saveLayout({ settingsWidth: layoutRef.current.settingsWidth });
  }, []);

  // Panel visibility toggles (persisted on click)
  const handleToggleSidebar = useCallback(() => {
    setShowSidebar((s) => {
      const next = !s;
      saveLayout({ showSidebar: next });
      return next;
    });
  }, []);

  const handleToggleLayers = useCallback(() => {
    setShowLayers((s) => {
      const next = !s;
      saveLayout({ showLayers: next });
      return next;
    });
  }, []);

  const handleToggleSettings = useCallback(() => {
    setShowSettings((s) => {
      const next = !s;
      saveLayout({ showSettings: next });
      return next;
    });
  }, []);

  // Reset layout to defaults and clear persistence
  const handleResetLayout = useCallback(() => {
    clearLayout();
    setSidebarWidth(DEFAULT_LAYOUT.sidebarWidth);
    setLayersWidth(DEFAULT_LAYOUT.layersWidth);
    setSettingsWidth(DEFAULT_LAYOUT.settingsWidth);
    setShowSidebar(DEFAULT_LAYOUT.showSidebar);
    setShowLayers(DEFAULT_LAYOUT.showLayers);
    setShowSettings(DEFAULT_LAYOUT.showSettings);
  }, []);

  const handleToggleTransform = useCallback(() => {
    canvasRef.current?.toggleTransform();
  }, []);

  const handleToggleTransformSnap = useCallback(() => {
    canvasRef.current?.toggleTransformSnap();
  }, []);

  return (
    <div className="app-container">
      {/* Desktop Menu Bar: File, Edit, Transform, Settings, View */}
      <MenuBar
        onOpenImage={handleOpenImage}
        onAddImageLayer={handleAddImageLayer}
        onNewProject={handleNewProject}
        onOpenPresetManager={() => setIsPresetManagerOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onToggleTransform={handleToggleTransform}
        onToggleTransformSnap={handleToggleTransformSnap}
        onToggleSidebar={handleToggleSidebar}
        onToggleLayers={handleToggleLayers}
        onToggleSettings={handleToggleSettings}
        onResetLayout={handleResetLayout}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomFit={handleZoomFit}
        showSidebar={showSidebar}
        showLayers={showLayers}
        showSettings={showSettings}
      />

      {/* Top Toolbar */}
      <TopBar
        onOpenImage={handleOpenImage}
        imageLoaded={imageDimensions !== undefined}
        imageDimensions={imageDimensions}
        getGlContext={getGlContext}
        zoomPercent={zoomPercent}
        isFit={isFit}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomFit={handleZoomFit}
        showSidebar={showSidebar}
        showLayers={showLayers}
        showSettings={showSettings}
        onToggleSidebar={handleToggleSidebar}
        onToggleLayers={handleToggleLayers}
        onToggleSettings={handleToggleSettings}
      />

      {/* Main Workspace with Resizable Splitters (Priority 2 Item 9) */}
      <main className="workspace-layout">
        {showSidebar && (
          <div style={{ width: `${sidebarWidth}px`, flexShrink: 0, height: '100%' }}>
            <Sidebar
              onOpenPresetManager={() => setIsPresetManagerOpen(true)}
              onAddImageLayer={handleAddImageLayer}
            />
          </div>
        )}

        {showSidebar && (
          <Splitter
            onResize={handleResizeSidebar}
            onResizeEnd={handleResizeSidebarEnd}
            ariaLabel="Resize Sidebar"
          />
        )}

        <div className="canvas-wrapper-flex">
          <Canvas
            ref={canvasRef}
            onImageDimensionsChange={setImageDimensions}
            onZoomChange={handleZoomChange}
            openFileDialogTrigger={openTrigger}
            openImageLayerTrigger={openImageLayerTrigger}
          />
        </div>

        {showLayers && (
          <Splitter
            onResize={handleResizeLayers}
            onResizeEnd={handleResizeLayersEnd}
            ariaLabel="Resize Layers Panel"
          />
        )}

        {showLayers && (
          <div style={{ width: `${layersWidth}px`, flexShrink: 0, height: '100%' }}>
            <LayersPanel />
          </div>
        )}

        {showSettings && (
          <Splitter
            onResize={handleResizeSettings}
            onResizeEnd={handleResizeSettingsEnd}
            ariaLabel="Resize Settings Panel"
          />
        )}

        {showSettings && (
          <div style={{ width: `${settingsWidth}px`, flexShrink: 0, height: '100%' }}>
            <SettingsPanel />
          </div>
        )}
      </main>

      {/* Preset Manager Modal (Priority 2 Item 8) */}
      <PresetManagerModal
        isOpen={isPresetManagerOpen}
        onClose={() => setIsPresetManagerOpen(false)}
      />

      {/* Keyboard Shortcuts Manager Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Confirmation Dialog on New Project / Open Image with Unsaved Changes (Item D) */}
      {confirmModalAction && (
        <div
          className="modal-backdrop"
          data-testid="confirm-new-project-backdrop"
          onClick={handleCancelConfirmModal}
        >
          <div
            className="modal-container confirm-modal"
            data-testid="confirm-new-project-modal"
            style={{ maxWidth: '420px', padding: '24px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '16px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: '#ef4444',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Unsaved Changes
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {confirmModalAction === 'open_image'
                    ? 'You have unsaved changes. Discard and open an image?'
                    : 'You have unsaved changes. Discard and start a new project?'}
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                ref={cancelBtnRef}
                type="button"
                className="btn-secondary"
                onClick={handleCancelConfirmModal}
                onKeyDown={(e) => {
                  if (isEnterKey(e)) {
                    e.preventDefault();
                    handleCancelConfirmModal();
                  }
                }}
                data-testid="confirm-new-project-cancel"
                autoFocus
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={handleConfirmDiscard}
                onKeyDown={(e) => {
                  if (isEnterKey(e)) {
                    e.preventDefault();
                    handleConfirmDiscard();
                  }
                }}
                data-testid="confirm-new-project-discard"
                style={{
                  background: '#ef4444',
                  color: '#ffffff',
                  border: 'none',
                  padding: '6px 14px',
                  borderRadius: 'var(--radius-sm)',
                  fontWeight: 500,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
