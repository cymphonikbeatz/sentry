import { useState, useRef, useCallback } from 'react';
import { TopBar, Sidebar, LayersPanel, SettingsPanel, Canvas, CanvasHandle } from './ui';

export function App() {
  const canvasRef = useRef<CanvasHandle>(null);

  // Active base image dimensions
  const [imageDimensions, setImageDimensions] = useState<
    { width: number; height: number } | undefined
  >(undefined);

  // File open trigger from TopBar to Canvas
  const [openTrigger, setOpenTrigger] = useState<number>(0);

  const handleOpenImage = useCallback(() => {
    setOpenTrigger((c) => c + 1);
  }, []);

  const getGlContext = useCallback(() => {
    return canvasRef.current?.getGlContext() ?? null;
  }, []);

  return (
    <div className="app-container">
      <TopBar
        onOpenImage={handleOpenImage}
        imageLoaded={imageDimensions !== undefined}
        imageDimensions={imageDimensions}
        getGlContext={getGlContext}
      />

      <main className="workspace-layout">
        <Sidebar />

        <Canvas
          ref={canvasRef}
          onImageDimensionsChange={setImageDimensions}
          openFileDialogTrigger={openTrigger}
        />

        <LayersPanel />

        <SettingsPanel />
      </main>
    </div>
  );
}

export default App;
