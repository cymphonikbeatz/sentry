import React, { useRef } from 'react';
import { layerStore } from '../layers/store';

export interface CoordinatePad2DProps {
  centerX: number;
  centerY: number;
  onChange: (cx: number, cy: number) => void;
  label?: string;
  testId?: string;
}

export const CoordinatePad2D: React.FC<CoordinatePad2DProps> = ({
  centerX,
  centerY,
  onChange,
  label = 'Vignette Center (X/Y)',
  testId = 'vignette-coordinate-pad',
}) => {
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
        <label className="settings-label">{label}</label>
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
        data-testid={testId}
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
