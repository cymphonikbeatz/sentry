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
  tokens,
} from './ui';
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

  // Panel visibility states (Priority 2 Item 5)
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [showLayers, setShowLayers] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState<boolean>(true);

  // Resizable Panel Widths (Priority 2 Item 9)
  const [sidebarWidth, setSidebarWidth] = useState<number>(tokens.density.sidebarWidthDefault);
  const [layersWidth, setLayersWidth] = useState<number>(tokens.density.layersWidthDefault);
  const [settingsWidth, setSettingsWidth] = useState<number>(tokens.density.settingsWidthDefault);

  // Modals
  const [isPresetManagerOpen, setIsPresetManagerOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shortcutManager.matches(e, 'shortcuts_manager')) {
        e.preventDefault();
        setIsShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleOpenImage = useCallback(() => {
    setOpenTrigger((c) => c + 1);
  }, []);

  const handleAddImageLayer = useCallback(() => {
    setOpenImageLayerTrigger((c) => c + 1);
  }, []);

  const handleNewProject = useCallback(() => {
    layerStore.newProject();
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

  // Panel resize callbacks with min/max clamps
  const handleResizeSidebar = useCallback((deltaPx: number) => {
    setSidebarWidth((w) =>
      Math.max(tokens.density.minPanelWidth, Math.min(tokens.density.maxPanelWidth, w + deltaPx))
    );
  }, []);

  const handleResizeLayers = useCallback((deltaPx: number) => {
    // Dragging handle between canvas and layers: moving left expands layers (delta is negative)
    setLayersWidth((w) =>
      Math.max(tokens.density.minPanelWidth, Math.min(tokens.density.maxPanelWidth, w - deltaPx))
    );
  }, []);

  const handleResizeSettings = useCallback((deltaPx: number) => {
    // Dragging handle between layers and settings: moving left expands settings (delta is negative)
    setSettingsWidth((w) =>
      Math.max(tokens.density.minPanelWidth, Math.min(tokens.density.maxPanelWidth, w - deltaPx))
    );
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
        onToggleSidebar={() => setShowSidebar((s) => !s)}
        onToggleLayers={() => setShowLayers((s) => !s)}
        onToggleSettings={() => setShowSettings((s) => !s)}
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
        onToggleSidebar={() => setShowSidebar((s) => !s)}
        onToggleLayers={() => setShowLayers((s) => !s)}
        onToggleSettings={() => setShowSettings((s) => !s)}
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
    </div>
  );
}

export default App;
