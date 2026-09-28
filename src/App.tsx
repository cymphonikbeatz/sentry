import { useState, useRef, useCallback } from 'react';
import { TopBar, Sidebar, LayersPanel, Canvas } from './ui';
import { Layer, BlendMode } from './layers/types';

export function App() {
  // Layer stack state (starts empty per acceptance criteria)
  const [layers, setLayers] = useState<Layer[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  // Image status info
  const [imageDimensions, setImageDimensions] = useState<
    { width: number; height: number } | undefined
  >(undefined);

  // File open trigger from TopBar to Canvas
  const [openTrigger, setOpenTrigger] = useState<number>(0);

  const testLayerCounter = useRef(1);

  // Triggered by clicking "⚡ Test Effect" under DEBUG in Sidebar
  const handleAddTestEffect = useCallback(() => {
    const count = testLayerCounter.current++;
    const newLayer: Layer = {
      id: `layer-${Date.now()}-${count}`,
      name: `Test Effect ${count}`,
      visible: true,
      opacity: 1.0,
      blendMode: 'Normal',
      type: 'effect',
      category: 'DEBUG',
      params: {},
      createdAt: Date.now(),
    };

    setLayers((prev) => [newLayer, ...prev]);
    setActiveLayerId(newLayer.id);
  }, []);

  const handleToggleVisibility = useCallback((id: string) => {
    setLayers((prev) =>
      prev.map((layer) =>
        layer.id === id ? { ...layer, visible: !layer.visible } : layer
      )
    );
  }, []);

  const handleUpdateOpacity = useCallback((id: string, opacity: number) => {
    setLayers((prev) =>
      prev.map((layer) => (layer.id === id ? { ...layer, opacity } : layer))
    );
  }, []);

  const handleUpdateBlendMode = useCallback(
    (id: string, blendMode: BlendMode) => {
      setLayers((prev) =>
        prev.map((layer) => (layer.id === id ? { ...layer, blendMode } : layer))
      );
    },
    []
  );

  const handleRemoveLayer = useCallback((id: string) => {
    setLayers((prev) => prev.filter((layer) => layer.id !== id));
    setActiveLayerId((prev) => (prev === id ? null : prev));
  }, []);

  const handleOpenImage = useCallback(() => {
    setOpenTrigger((c) => c + 1);
  }, []);

  return (
    <div className="app-container">
      <TopBar
        onOpenImage={handleOpenImage}
        imageLoaded={imageDimensions !== undefined}
        imageDimensions={imageDimensions}
      />

      <main className="workspace-layout">
        <Sidebar onAddTestEffect={handleAddTestEffect} />

        <Canvas
          onImageDimensionsChange={setImageDimensions}
          openFileDialogTrigger={openTrigger}
        />

        <LayersPanel
          layers={layers}
          activeLayerId={activeLayerId}
          onSelectLayer={setActiveLayerId}
          onToggleVisibility={handleToggleVisibility}
          onUpdateOpacity={handleUpdateOpacity}
          onUpdateBlendMode={handleUpdateBlendMode}
          onRemoveLayer={handleRemoveLayer}
          onAddLayer={handleAddTestEffect}
        />
      </main>
    </div>
  );
}

export default App;
