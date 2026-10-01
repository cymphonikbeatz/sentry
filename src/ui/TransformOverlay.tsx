import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Layer, ImageLayerParams } from '../layers/types';
import { layerStore } from '../layers/store';
import { compositor } from '../layers/compositor';
import { ViewportBounds, calculateAspectFit, imageToScreenCoords } from '../layers/coordinates';

interface TransformOverlayProps {
  layer: Layer;
  bounds: ViewportBounds;
  canvasWidth: number;
  canvasHeight: number;
  onCommit?: () => void;
  onCancel?: () => void;
}

type HandleType = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move' | 'rot-nw' | 'rot-ne' | 'rot-se' | 'rot-sw';

export const TransformOverlay: React.FC<TransformOverlayProps> = ({
  layer,
  bounds,
  canvasWidth,
  canvasHeight,
  onCommit,
  onCancel,
}) => {
  const params = layer.params as ImageLayerParams;
  const initialParamsRef = useRef<ImageLayerParams>(params);

  // Drag interaction state
  const [, setActiveHandle] = useState<HandleType | null>(null);
  const [hudInfo, setHudInfo] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    angle: number;
    scale: number;
    visible: boolean;
    screenX: number;
    screenY: number;
  }>({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    angle: 0,
    scale: 1,
    visible: false,
    screenX: 0,
    screenY: 0,
  });

  const dragSessionRef = useRef<{
    handle: HandleType;
    startX: number;
    startY: number;
    startParams: ImageLayerParams;
    centerScreen: { x: number; y: number };
    unscaledHalfW: number;
    unscaledHalfH: number;
    fitScale: number;
  } | null>(null);

  // Retrieve layer image texture dimensions
  const texEntry = compositor.getImageLayerEntry(layer.id);
  const imgWidth = texEntry?.width || canvasWidth || 1920;
  const imgHeight = texEntry?.height || canvasHeight || 1080;

  // Calculate fitScale
  const fitMode = params.fit || 'none';
  let fitScale = 1.0;
  if (fitMode === 'cover') {
    fitScale = Math.max(canvasWidth / imgWidth, canvasHeight / imgHeight);
  } else if (fitMode === 'contain') {
    fitScale = Math.min(canvasWidth / imgWidth, canvasHeight / imgHeight);
  }

  const baseScale = params.scale ?? 1.0;
  const sx = baseScale * (params.scaleX ?? 1.0);
  const sy = baseScale * (params.scaleY ?? 1.0);

  // Screen metrics
  const fitRect = calculateAspectFit(bounds);
  const layerWidthCanvasPx = imgWidth * sx * fitScale;
  const layerHeightCanvasPx = imgHeight * sy * fitScale;

  const layerWidthScreen = layerWidthCanvasPx * fitRect.scale;
  const layerHeightScreen = layerHeightCanvasPx * fitRect.scale;

  // Center on screen
  const centerU = 0.5 + (params.offsetX || 0.0);
  const centerV = 0.5 + (params.offsetY || 0.0);
  const centerScreen = imageToScreenCoords({ u: centerU, v: centerV }, bounds);

  const rotationDeg = params.rotation || 0;
  const rad = (rotationDeg * Math.PI) / 180.0;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  // Rotates vector in screen space (screen Y increases downward; CCW in GL -> top tilts left)
  const rotatePoint = useCallback(
    (dx: number, dy: number): { x: number; y: number } => {
      // Clockwise screen transformation matching shader GL coordinates
      return {
        x: dx * cosR - dy * sinR,
        y: dx * sinR + dy * cosR,
      };
    },
    [cosR, sinR]
  );

  const halfW = layerWidthScreen / 2.0;
  const halfH = layerHeightScreen / 2.0;

  // Handles relative to center
  const rawHandles: Record<string, { dx: number; dy: number; cursor: string }> = {
    nw: { dx: -halfW, dy: -halfH, cursor: 'nwse-resize' },
    n: { dx: 0, dy: -halfH, cursor: 'ns-resize' },
    ne: { dx: halfW, dy: -halfH, cursor: 'nesw-resize' },
    e: { dx: halfW, dy: 0, cursor: 'ew-resize' },
    se: { dx: halfW, dy: halfH, cursor: 'nwse-resize' },
    s: { dx: 0, dy: halfH, cursor: 'ns-resize' },
    sw: { dx: -halfW, dy: halfH, cursor: 'nesw-resize' },
    w: { dx: -halfW, dy: 0, cursor: 'ew-resize' },
  };

  // Rotated handle points
  const handleCoords: Record<string, { x: number; y: number }> = {};
  for (const [key, pt] of Object.entries(rawHandles)) {
    const rotated = rotatePoint(pt.dx, pt.dy);
    handleCoords[key] = {
      x: centerScreen.x + rotated.x,
      y: centerScreen.y + rotated.y,
    };
  }

  // Corner rotation hot spots slightly offset outside corners
  const rotDistance = 24;
  const rotCoords: Record<string, { x: number; y: number }> = {
    'rot-nw': {
      x: centerScreen.x + rotatePoint(-halfW - rotDistance, -halfH - rotDistance).x,
      y: centerScreen.y + rotatePoint(-halfW - rotDistance, -halfH - rotDistance).y,
    },
    'rot-ne': {
      x: centerScreen.x + rotatePoint(halfW + rotDistance, -halfH - rotDistance).x,
      y: centerScreen.y + rotatePoint(halfW + rotDistance, -halfH - rotDistance).y,
    },
    'rot-se': {
      x: centerScreen.x + rotatePoint(halfW + rotDistance, halfH + rotDistance).x,
      y: centerScreen.y + rotatePoint(halfW + rotDistance, halfH + rotDistance).y,
    },
    'rot-sw': {
      x: centerScreen.x + rotatePoint(-halfW - rotDistance, halfH + rotDistance).x,
      y: centerScreen.y + rotatePoint(-halfW - rotDistance, halfH + rotDistance).y,
    },
  };

  // Polygon points for bounding box
  const polyPoints = [
    `${handleCoords.nw.x},${handleCoords.nw.y}`,
    `${handleCoords.ne.x},${handleCoords.ne.y}`,
    `${handleCoords.se.x},${handleCoords.se.y}`,
    `${handleCoords.sw.x},${handleCoords.sw.y}`,
  ].join(' ');

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (dragCleanupRef.current) {
        dragCleanupRef.current();
        dragCleanupRef.current = null;
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent, handle: HandleType) => {
    e.stopPropagation();
    e.preventDefault();

    if (dragCleanupRef.current) {
      dragCleanupRef.current();
      dragCleanupRef.current = null;
    }

    setActiveHandle(handle);
    layerStore.beginTransaction();

    const session = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startParams: { ...params },
      centerScreen: { ...centerScreen },
      unscaledHalfW: (imgWidth * fitScale * fitRect.scale) / 2.0,
      unscaledHalfH: (imgHeight * fitScale * fitRect.scale) / 2.0,
      fitScale,
    };
    dragSessionRef.current = session;

    setHudInfo({
      x: Math.round((params.offsetX || 0) * canvasWidth),
      y: Math.round(-(params.offsetY || 0) * canvasHeight),
      w: Math.round(layerWidthCanvasPx),
      h: Math.round(layerHeightCanvasPx),
      angle: Math.round(rotationDeg),
      scale: parseFloat(baseScale.toFixed(2)),
      visible: true,
      screenX: e.clientX + 16,
      screenY: e.clientY - 30,
    });

    const onWindowPointerMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      moveEv.stopPropagation();

      const dx = moveEv.clientX - session.startX;
      const dy = moveEv.clientY - session.startY;

      const startP = session.startParams;
      let nextParams: ImageLayerParams = { ...startP };

      if (session.handle === 'move') {
        // Convert screen delta to normalized canvas units
        const dU = dx / fitRect.width;
        const dV = -dy / fitRect.height;
        nextParams = {
          ...nextParams,
          offsetX: parseFloat(((startP.offsetX || 0) + dU).toFixed(4)),
          offsetY: parseFloat(((startP.offsetY || 0) + dV).toFixed(4)),
        };
      } else if (session.handle.startsWith('rot-')) {
        // Rotation relative to center point on screen
        const currentMouseAngle = Math.atan2(moveEv.clientY - session.centerScreen.y, moveEv.clientX - session.centerScreen.x);
        const startMouseAngle = Math.atan2(session.startY - session.centerScreen.y, session.startX - session.centerScreen.x);
        let angleDiff = ((currentMouseAngle - startMouseAngle) * 180) / Math.PI;

        let newAngle = (startP.rotation || 0) + angleDiff;
        if (moveEv.shiftKey) {
          // Shift-key snaps to 15° increments (Photoshop parity)
          newAngle = Math.round(newAngle / 15) * 15;
        }
        while (newAngle > 180) newAngle -= 360;
        while (newAngle < -180) newAngle += 360;

        nextParams = {
          ...nextParams,
          rotation: Math.round(newAngle),
        };
      } else {
        // Scaling through handles: NW, NE, SE, SW, N, S, E, W
        const radR = ((startP.rotation || 0) * Math.PI) / 180;
        const localDx = dx * Math.cos(-radR) - dy * Math.sin(-radR);
        const localDy = dx * Math.sin(-radR) + dy * Math.cos(-radR);

        const unscaledW = session.unscaledHalfW * 2.0;
        const unscaledH = session.unscaledHalfH * 2.0;

        let curW = unscaledW * (startP.scale ?? 1.0) * (startP.scaleX ?? 1.0);
        let curH = unscaledH * (startP.scale ?? 1.0) * (startP.scaleY ?? 1.0);

        const hdl = session.handle;
        let newW = curW;
        let newH = curH;

        if (hdl === 'e') {
          newW = Math.max(20, curW + localDx * 2);
        } else if (hdl === 'w') {
          newW = Math.max(20, curW - localDx * 2);
        } else if (hdl === 's') {
          newH = Math.max(20, curH + localDy * 2);
        } else if (hdl === 'n') {
          newH = Math.max(20, curH - localDy * 2);
        } else if (hdl === 'se') {
          newW = Math.max(20, curW + localDx * 2);
          newH = Math.max(20, curH + localDy * 2);
        } else if (hdl === 'sw') {
          newW = Math.max(20, curW - localDx * 2);
          newH = Math.max(20, curH + localDy * 2);
        } else if (hdl === 'ne') {
          newW = Math.max(20, curW + localDx * 2);
          newH = Math.max(20, curH - localDy * 2);
        } else if (hdl === 'nw') {
          newW = Math.max(20, curW - localDx * 2);
          newH = Math.max(20, curH - localDy * 2);
        }

        const lockAspect = startP.maintainAspectRatio ?? true;
        const shouldLockAspect = moveEv.shiftKey ? !lockAspect : lockAspect;

        if (shouldLockAspect) {
          let uniformScaleFactor = 1.0;
          if (['e', 'w'].includes(hdl)) {
            // Dragging horizontal edge: proportional scale driven by width
            uniformScaleFactor = newW / curW;
          } else if (['n', 's'].includes(hdl)) {
            // Dragging vertical edge: proportional scale driven by height
            uniformScaleFactor = newH / curH;
          } else {
            // Corner handles (nw, ne, se, sw): pick dominant movement axis
            const scaleFromW = newW / curW;
            const scaleFromH = newH / curH;
            uniformScaleFactor =
              Math.abs(scaleFromW - 1) > Math.abs(scaleFromH - 1) ? scaleFromW : scaleFromH;
          }

          const targetScale = Math.max(
            0.05,
            Math.min(10.0, (startP.scale ?? 1.0) * uniformScaleFactor)
          );

          nextParams = {
            ...nextParams,
            scale: parseFloat(targetScale.toFixed(3)),
            scaleX: startP.scaleX ?? 1.0,
            scaleY: startP.scaleY ?? 1.0,
          };
        } else {
          // Free transform: scaleX and scaleY adjust independently
          const scaleFactorX = (newW / curW) * (startP.scaleX ?? 1.0);
          const scaleFactorY = (newH / curH) * (startP.scaleY ?? 1.0);
          nextParams = {
            ...nextParams,
            scale: startP.scale ?? 1.0,
            scaleX: parseFloat(Math.max(0.05, Math.min(10.0, scaleFactorX)).toFixed(3)),
            scaleY: parseFloat(Math.max(0.05, Math.min(10.0, scaleFactorY)).toFixed(3)),
          };
        }
      }

      layerStore.updateParams(layer.id, nextParams);

      const updatedBase = nextParams.scale ?? 1.0;
      const updatedW = imgWidth * updatedBase * (nextParams.scaleX ?? 1.0) * session.fitScale;
      const updatedH = imgHeight * updatedBase * (nextParams.scaleY ?? 1.0) * session.fitScale;

      setHudInfo({
        x: Math.round((nextParams.offsetX || 0) * canvasWidth),
        y: Math.round(-(nextParams.offsetY || 0) * canvasHeight),
        w: Math.round(updatedW),
        h: Math.round(updatedH),
        angle: Math.round(nextParams.rotation || 0),
        scale: parseFloat(updatedBase.toFixed(2)),
        visible: true,
        screenX: moveEv.clientX + 16,
        screenY: moveEv.clientY - 30,
      });
    };

    const onWindowPointerUp = (upEv: PointerEvent) => {
      upEv.preventDefault();
      upEv.stopPropagation();

      if (dragCleanupRef.current) {
        dragCleanupRef.current();
        dragCleanupRef.current = null;
      }

      dragSessionRef.current = null;
      setActiveHandle(null);
      setHudInfo((prev) => ({ ...prev, visible: false }));
      layerStore.commit();
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);

    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
    };
  };

  // Keyboard navigation: Enter to commit, Escape to cancel, Arrow keys to nudge
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onCommit?.();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        layerStore.updateParams(layer.id, initialParamsRef.current);
        onCancel?.();
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const du = step / canvasWidth;
        const dv = step / canvasHeight;

        let nextX = params.offsetX || 0;
        let nextY = params.offsetY || 0;

        if (e.key === 'ArrowLeft') nextX -= du;
        if (e.key === 'ArrowRight') nextX += du;
        if (e.key === 'ArrowUp') nextY += dv;
        if (e.key === 'ArrowDown') nextY -= dv;

        layerStore.updateParams(layer.id, {
          ...params,
          offsetX: parseFloat(nextX.toFixed(4)),
          offsetY: parseFloat(nextY.toFixed(4)),
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canvasWidth, canvasHeight, layer.id, onCommit, onCancel, params]);

  return (
    <div
      className="transform-overlay-root"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 10,
      }}
    >
      <svg
        style={{
          width: '100%',
          height: '100%',
          position: 'absolute',
          top: 0,
          left: 0,
          overflow: 'visible',
        }}
      >
        {/* Bounding Box Polygon */}
        <polygon
          points={polyPoints}
          fill="rgba(56, 189, 248, 0.04)"
          stroke="var(--accent, #38bdf8)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          style={{ cursor: 'move', pointerEvents: 'auto' }}
          onPointerDown={(e) => handlePointerDown(e, 'move')}
          data-testid="transform-bounding-box"
        />

        {/* Center Pivot Point */}
        <g transform={`translate(${centerScreen.x}, ${centerScreen.y})`}>
          <circle r={4} fill="none" stroke="var(--accent, #38bdf8)" strokeWidth={1.5} />
          <line x1={-7} y1={0} x2={7} y2={0} stroke="var(--accent, #38bdf8)" strokeWidth={1} />
          <line x1={0} y1={-7} x2={0} y2={7} stroke="var(--accent, #38bdf8)" strokeWidth={1} />
        </g>

        {/* Photoshop-style Rotation Arrows at Corners */}
        {Object.entries(rotCoords).map(([key, pt]) => {
          // Angle FROM the center TO this corner (radial direction)
          const radialAngle = Math.atan2(
            pt.y - centerScreen.y,
            pt.x - centerScreen.x
          );

          // The rotation arrow should be TANGENTIAL to the rotation circle,
          // NOT radial. Tangent is perpendicular to the radius (+90°).
          // This makes the arrow curve around the corner suggesting circular motion.
          const tangentAngle = radialAngle + Math.PI / 2;

          // Arc radius and sweep for the curved arrow
          const arcR = 14;
          const sweepRad = (60 * Math.PI) / 180; // 60° arc

          const startAngleRad = tangentAngle - sweepRad / 2;
          const endAngleRad = tangentAngle + sweepRad / 2;

          const x1 = pt.x + arcR * Math.cos(startAngleRad);
          const y1 = pt.y + arcR * Math.sin(startAngleRad);
          const x2 = pt.x + arcR * Math.cos(endAngleRad);
          const y2 = pt.y + arcR * Math.sin(endAngleRad);

          // Arrowhead at end of arc, pointing in the arc's travel direction.
          // For a CW arc (sweep-flag=1), the tangent at the endpoint
          // is perpendicular to the radius, rotated -90° (clockwise).
          const arrowTangent = endAngleRad - Math.PI / 2;
          const arrowLen = 5;
          const ax1 = x2 + arrowLen * Math.cos(arrowTangent - 0.45);
          const ay1 = y2 + arrowLen * Math.sin(arrowTangent - 0.45);
          const ax2 = x2 + arrowLen * Math.cos(arrowTangent + 0.45);
          const ay2 = y2 + arrowLen * Math.sin(arrowTangent + 0.45);

          return (
            <g key={key}>
              {/* Invisible larger hit zone for easy grabbing */}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={18}
                fill="transparent"
                style={{ cursor: 'grab', pointerEvents: 'auto' }}
                onPointerDown={(e) => handlePointerDown(e, key as HandleType)}
                data-testid={`transform-${key}`}
              >
                <title>Drag to Rotate (Shift snaps 15°)</title>
              </circle>
              {/* Visible curved arrow */}
              <path
                d={`M ${x1} ${y1} A ${arcR} ${arcR} 0 0 1 ${x2} ${y2}`}
                fill="none"
                stroke="var(--accent, #ff8a4c)"
                strokeWidth={1.5}
                strokeLinecap="round"
                style={{ pointerEvents: 'none' }}
              />
              {/* Arrowhead */}
              <polygon
                points={`${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}`}
                fill="var(--accent, #ff8a4c)"
                style={{ pointerEvents: 'none' }}
              />
            </g>
          );
        })}

        {/* 8 Anchor Control Handles */}
        {Object.entries(handleCoords).map(([key, pt]) => {
          const isCorner = ['nw', 'ne', 'se', 'sw'].includes(key);
          const handleSize = isCorner ? 9 : 7;
          return (
            <rect
              key={key}
              x={pt.x - handleSize / 2}
              y={pt.y - handleSize / 2}
              width={handleSize}
              height={handleSize}
              fill="#ffffff"
              stroke="var(--accent, #38bdf8)"
              strokeWidth={1.5}
              style={{
                cursor: rawHandles[key].cursor,
                pointerEvents: 'auto',
              }}
              onPointerDown={(e) => handlePointerDown(e, key as HandleType)}
              data-testid={`transform-handle-${key}`}
            />
          );
        })}
      </svg>

      {/* Floating HUD Tooltip (Position, Dimensions, Scale, Angle) */}
      {hudInfo.visible && (
        <div
          className="transform-hud-tooltip"
          style={{
            position: 'absolute',
            left: `${hudInfo.screenX}px`,
            top: `${hudInfo.screenY}px`,
            background: 'rgba(15, 23, 42, 0.92)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            borderRadius: '4px',
            padding: '4px 8px',
            fontSize: '10.5px',
            fontFamily: 'monospace',
            color: '#f8fafc',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)',
            pointerEvents: 'none',
            zIndex: 20,
            display: 'flex',
            gap: '8px',
          }}
        >
          <span>
            W: <b>{hudInfo.w}px</b>
          </span>
          <span>
            H: <b>{hudInfo.h}px</b>
          </span>
          {hudInfo.angle !== 0 && (
            <span>
              ∠ <b>{hudInfo.angle}°</b>
            </span>
          )}
          <span>
            S: <b>{Math.round(hudInfo.scale * 100)}%</b>
          </span>
        </div>
      )}
    </div>
  );
};
