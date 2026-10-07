import React, { useRef, useState, useEffect, useCallback } from 'react';
import './TransformOverlay.css';
import { Magnet, ChevronDown, RotateCcw } from 'lucide-react';
import { Layer, ImageLayerParams } from '../layers/types';
import { layerStore } from '../layers/store';
import { compositor } from '../layers/compositor';
import { ViewportBounds, calculateAspectFit, imageToScreenCoords } from '../layers/coordinates';
import {
  SnapConfig,
  DEFAULT_SNAP_CONFIG,
  loadSnapSettings,
  saveSnapSettings,
  resolveRotationAngle,
  resolveMovePosition,
  resolveScale,
  clampRotationStep,
  clampGridSize,
  clampScaleStep,
  isSnapActive,
} from '../layers/transformSnap';
import { shortcutManager, useShortcuts, formatBinding } from './shortcutManager';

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

  // Snap settings & persistence
  const [snapEnabled, setSnapEnabled] = useState<boolean>(() => loadSnapSettings().enabled);
  const [snapConfig, setSnapConfig] = useState<SnapConfig>(() => loadSnapSettings().config);
  const [isPopoverOpen, setIsPopoverOpen] = useState<boolean>(false);
  const snapEnabledRef = useRef<boolean>(snapEnabled);
  const snapConfigRef = useRef<SnapConfig>(snapConfig);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    snapEnabledRef.current = snapEnabled;
  }, [snapEnabled]);

  useEffect(() => {
    snapConfigRef.current = snapConfig;
  }, [snapConfig]);

  // Read shortcut live from shortcutManager
  const shortcuts = useShortcuts();
  const snapShortcut = shortcuts.find((s) => s.id === 'toggle_transform_snap');
  const shortcutDisplay = snapShortcut ? formatBinding(snapShortcut.binding) : 'Cmd+Shift+T';

  // Drag interaction state
  const [activeHandle, setActiveHandle] = useState<HandleType | null>(null);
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
    isSnapped: boolean;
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
    isSnapped: false,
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

    const initialIsSnapped = handle.startsWith('rot-')
      ? (e.shiftKey || isSnapActive(snapEnabledRef.current, { altKey: e.altKey }))
      : isSnapActive(snapEnabledRef.current, { altKey: e.altKey });

    setHudInfo({
      x: Math.round((params.offsetX || 0) * canvasWidth),
      y: Math.round(-(params.offsetY || 0) * canvasHeight),
      w: Math.round(layerWidthCanvasPx),
      h: Math.round(layerHeightCanvasPx),
      angle: initialIsSnapped ? Math.round(rotationDeg) : parseFloat(rotationDeg.toFixed(2)),
      scale: parseFloat(baseScale.toFixed(2)),
      visible: true,
      screenX: e.clientX + 16,
      screenY: e.clientY - 30,
      isSnapped: initialIsSnapped,
    });

    const onWindowPointerMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      moveEv.stopPropagation();

      const dx = moveEv.clientX - session.startX;
      const dy = moveEv.clientY - session.startY;

      const startP = session.startParams;
      let nextParams: ImageLayerParams = { ...startP };
      let currentIsSnapped = false;

      if (session.handle === 'move') {
        // Convert screen delta to normalized canvas units
        const dU = dx / fitRect.width;
        const dV = -dy / fitRect.height;
        const rawOffsetX = (startP.offsetX || 0) + dU;
        const rawOffsetY = (startP.offsetY || 0) + dV;

        // Convert layer center to source-image pixels for zoom-independent discrete snapping
        const rawCenterSourceX = (0.5 + rawOffsetX) * canvasWidth;
        const rawCenterSourceY = (0.5 - rawOffsetY) * canvasHeight;

        const moveRes = resolveMovePosition(
          { x: rawCenterSourceX, y: rawCenterSourceY },
          snapEnabledRef.current,
          { altKey: moveEv.altKey },
          snapConfigRef.current
        );

        if (moveRes.isSnapped) {
          const finalOffsetX = parseFloat((moveRes.position.x / canvasWidth - 0.5).toFixed(6));
          const finalOffsetY = parseFloat((0.5 - moveRes.position.y / canvasHeight).toFixed(6));
          nextParams = {
            ...nextParams,
            offsetX: finalOffsetX,
            offsetY: finalOffsetY,
          };
        } else {
          nextParams = {
            ...nextParams,
            offsetX: rawOffsetX,
            offsetY: rawOffsetY,
          };
        }
        currentIsSnapped = moveRes.isSnapped;
      } else if (session.handle.startsWith('rot-')) {
        // Rotation relative to center point on screen
        const currentMouseAngle = Math.atan2(
          moveEv.clientY - session.centerScreen.y,
          moveEv.clientX - session.centerScreen.x
        );
        const startMouseAngle = Math.atan2(
          session.startY - session.centerScreen.y,
          session.startX - session.centerScreen.x
        );
        const angleDiff = ((currentMouseAngle - startMouseAngle) * 180) / Math.PI;
        const rawAngle = (startP.rotation || 0) + angleDiff;

        const rotRes = resolveRotationAngle(
          rawAngle,
          snapEnabledRef.current,
          { altKey: moveEv.altKey, shiftKey: moveEv.shiftKey },
          snapConfigRef.current
        );

        nextParams = {
          ...nextParams,
          rotation: rotRes.angle,
        };
        currentIsSnapped = rotRes.isSnapped;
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
            uniformScaleFactor = newW / curW;
          } else if (['n', 's'].includes(hdl)) {
            uniformScaleFactor = newH / curH;
          } else {
            const scaleFromW = newW / curW;
            const scaleFromH = newH / curH;
            uniformScaleFactor =
              Math.abs(scaleFromW - 1) > Math.abs(scaleFromH - 1) ? scaleFromW : scaleFromH;
          }

          const rawTargetScale = (startP.scale ?? 1.0) * uniformScaleFactor;
          const scaleRes = resolveScale(
            rawTargetScale,
            snapEnabledRef.current,
            { altKey: moveEv.altKey },
            snapConfigRef.current
          );

          nextParams = {
            ...nextParams,
            scale: scaleRes.scale,
            scaleX: startP.scaleX ?? 1.0,
            scaleY: startP.scaleY ?? 1.0,
          };
          currentIsSnapped = scaleRes.isSnapped;
        } else {
          // Free transform: scaleX and scaleY adjust independently
          const rawScaleFactorX = (newW / curW) * (startP.scaleX ?? 1.0);
          const rawScaleFactorY = (newH / curH) * (startP.scaleY ?? 1.0);

          const scaleResX = resolveScale(
            rawScaleFactorX,
            snapEnabledRef.current,
            { altKey: moveEv.altKey },
            snapConfigRef.current
          );
          const scaleResY = resolveScale(
            rawScaleFactorY,
            snapEnabledRef.current,
            { altKey: moveEv.altKey },
            snapConfigRef.current
          );

          nextParams = {
            ...nextParams,
            scale: startP.scale ?? 1.0,
            scaleX: scaleResX.scale,
            scaleY: scaleResY.scale,
          };
          currentIsSnapped = scaleResX.isSnapped || scaleResY.isSnapped;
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
        angle: currentIsSnapped
          ? Math.round(nextParams.rotation || 0)
          : parseFloat((nextParams.rotation || 0).toFixed(2)),
        scale: parseFloat(updatedBase.toFixed(2)),
        visible: true,
        screenX: moveEv.clientX + 16,
        screenY: moveEv.clientY - 30,
        isSnapped: currentIsSnapped,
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

  // Keyboard navigation & Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shortcutManager.matches(e, 'toggle_transform_snap')) {
        e.preventDefault();
        setSnapEnabled((prev) => {
          const next = !prev;
          saveSnapSettings(next, snapConfigRef.current);
          return next;
        });
        return;
      }

      if (shortcutManager.matches(e, 'commit_transform')) {
        e.preventDefault();
        onCommit?.();
      } else if (shortcutManager.matches(e, 'cancel_transform')) {
        e.preventDefault();
        layerStore.updateParams(layer.id, initialParamsRef.current);
        onCancel?.();
      } else {
        const isLeft = shortcutManager.matches(e, 'nudge_layer_left', { allowShift: true });
        const isRight = shortcutManager.matches(e, 'nudge_layer_right', { allowShift: true });
        const isUp = shortcutManager.matches(e, 'nudge_layer_up', { allowShift: true });
        const isDown = shortcutManager.matches(e, 'nudge_layer_down', { allowShift: true });

        if (isLeft || isRight || isUp || isDown) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const du = step / canvasWidth;
          const dv = step / canvasHeight;

          let nextX = params.offsetX || 0;
          let nextY = params.offsetY || 0;

          if (isLeft) nextX -= du;
          if (isRight) nextX += du;
          if (isUp) nextY += dv;
          if (isDown) nextY -= dv;

          layerStore.updateParams(layer.id, {
            ...params,
            offsetX: parseFloat(nextX.toFixed(4)),
            offsetY: parseFloat(nextY.toFixed(4)),
          });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canvasWidth, canvasHeight, layer.id, onCommit, onCancel, params]);

  // Click outside to close popover
  useEffect(() => {
    if (!isPopoverOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [isPopoverOpen]);

  const handleResetDefaults = () => {
    setSnapConfig({ ...DEFAULT_SNAP_CONFIG });
    saveSnapSettings(snapEnabled, { ...DEFAULT_SNAP_CONFIG });
  };

  const handleUpdateStep = (key: keyof SnapConfig, value: number) => {
    setSnapConfig((prev) => {
      const updated: SnapConfig = { ...prev };
      if (key === 'rotationStep') updated.rotationStep = clampRotationStep(value);
      if (key === 'gridSize') updated.gridSize = clampGridSize(value);
      if (key === 'scaleStep') updated.scaleStep = clampScaleStep(value);
      saveSnapSettings(snapEnabled, updated);
      return updated;
    });
  };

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

      {/* Transform Options Bar (Snap Toggle + Step Config Popover) */}
      <div
        className="transform-options-bar"
        data-testid="transform-options-bar"
        ref={popoverRef}
        style={{
          position: 'absolute',
          left: `${Math.round(centerScreen.x)}px`,
          top: `${Math.max(14, Math.round(centerScreen.y - halfH - 40))}px`,
          transform: 'translateX(-50%)',
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          background: 'rgba(15, 23, 42, 0.92)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: '5px',
          padding: '2px 3px',
          gap: '2px',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
          zIndex: 25,
        }}
      >
        <button
          type="button"
          onClick={() => {
            setSnapEnabled((prev) => {
              const next = !prev;
              saveSnapSettings(next, snapConfig);
              return next;
            });
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setIsPopoverOpen((prev) => !prev);
          }}
          className={`transform-snap-btn ${snapEnabled ? 'active' : ''}`}
          data-testid="transform-snap-toggle"
          title={`Toggle Transform Snap (${shortcutDisplay}) • Currently ${snapEnabled ? 'ON (Discrete)' : 'OFF (Continuous)'} • Right-click for options`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '24px',
            height: '24px',
            borderRadius: '4px',
            border: snapEnabled ? '1px solid var(--accent, #38bdf8)' : '1px solid transparent',
            background: snapEnabled ? 'var(--accent, #38bdf8)' : 'transparent',
            color: snapEnabled ? '#0f172a' : 'rgba(248, 250, 252, 0.75)',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <Magnet size={13} strokeWidth={snapEnabled ? 2.5 : 2} />
        </button>

        <button
          type="button"
          onClick={() => setIsPopoverOpen((prev) => !prev)}
          className="transform-snap-chevron"
          data-testid="transform-snap-popover-toggle"
          title="Configure Snap Steps"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '14px',
            height: '24px',
            borderRadius: '3px',
            border: 'none',
            background: isPopoverOpen ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
            color: 'rgba(248, 250, 252, 0.7)',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <ChevronDown size={11} />
        </button>

        {isPopoverOpen && (
          <div
            className="transform-snap-popover"
            data-testid="transform-snap-popover"
            style={{
              position: 'absolute',
              top: '32px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '190px',
              background: 'rgba(15, 23, 42, 0.96)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '6px',
              padding: '8px 10px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
              color: '#f8fafc',
              fontSize: '11px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              zIndex: 35,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                paddingBottom: '4px',
              }}
            >
              <span style={{ fontWeight: 600, fontSize: '10.5px', color: '#94a3b8' }}>
                Snap Increments
              </span>
              <button
                type="button"
                onClick={handleResetDefaults}
                data-testid="transform-snap-reset"
                title="Reset to defaults"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--accent, #38bdf8)',
                  cursor: 'pointer',
                  fontSize: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '2px',
                  padding: '2px 4px',
                }}
              >
                <RotateCcw size={9} /> Reset
              </button>
            </div>

            {/* Rotation Step */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="snap-rot-step" style={{ color: '#cbd5e1', fontSize: '10.5px' }}>
                Rotation Step
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                <input
                  id="snap-rot-step"
                  data-testid="transform-snap-rotation-step"
                  type="number"
                  min={1}
                  max={90}
                  value={snapConfig.rotationStep}
                  onChange={(e) => handleUpdateStep('rotationStep', Number(e.target.value))}
                  style={{
                    width: '44px',
                    padding: '2px 4px',
                    fontSize: '11px',
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '3px',
                    color: '#fff',
                    textAlign: 'right',
                  }}
                />
                <span style={{ color: '#64748b', fontSize: '10.5px' }}>°</span>
              </div>
            </div>

            {/* Move Grid Size */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label
                  htmlFor="snap-grid-size"
                  title="Move grid is anchored to source-image top-left corner (0, 0)"
                  style={{ color: '#cbd5e1', fontSize: '10.5px', cursor: 'help' }}
                >
                  Move Grid
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <input
                    id="snap-grid-size"
                    data-testid="transform-snap-grid-size"
                    type="number"
                    min={1}
                    max={100}
                    value={snapConfig.gridSize}
                    onChange={(e) => handleUpdateStep('gridSize', Number(e.target.value))}
                    title="Move grid step in source-image pixels (anchored to top-left 0,0)"
                    style={{
                      width: '44px',
                      padding: '2px 4px',
                      fontSize: '11px',
                      background: 'rgba(0,0,0,0.4)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '3px',
                      color: '#fff',
                      textAlign: 'right',
                    }}
                  />
                  <span style={{ color: '#64748b', fontSize: '10.5px' }}>px</span>
                </div>
              </div>
              <span style={{ fontSize: '9px', color: '#64748b' }}>
                Anchored to top-left (0,0)
              </span>
            </div>

            {/* Scale Step */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="snap-scale-step" style={{ color: '#cbd5e1', fontSize: '10.5px' }}>
                Scale Step
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                <input
                  id="snap-scale-step"
                  data-testid="transform-snap-scale-step"
                  type="number"
                  min={1}
                  max={25}
                  value={snapConfig.scaleStep}
                  onChange={(e) => handleUpdateStep('scaleStep', Number(e.target.value))}
                  style={{
                    width: '44px',
                    padding: '2px 4px',
                    fontSize: '11px',
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '3px',
                    color: '#fff',
                    textAlign: 'right',
                  }}
                />
                <span style={{ color: '#64748b', fontSize: '10.5px' }}>%</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating HUD Tooltip (Position, Dimensions, Scale, Angle, SNAP Badge) */}
      {hudInfo.visible && (
        <div
          className="transform-hud-tooltip"
          data-testid="transform-hud"
          style={{
            position: 'absolute',
            left: `${hudInfo.screenX}px`,
            top: `${hudInfo.screenY}px`,
            background: 'rgba(15, 23, 42, 0.94)',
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
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {hudInfo.isSnapped && (
            <span
              className="transform-snap-badge"
              data-testid="transform-snap-badge"
              style={{
                background: 'var(--accent, #38bdf8)',
                color: '#0f172a',
                fontWeight: 700,
                fontSize: '9px',
                padding: '1px 4px',
                borderRadius: '2px',
                letterSpacing: '0.5px',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              SNAP
            </span>
          )}
          {activeHandle === 'move' && (
            <>
              <span>
                X: <b>{hudInfo.x}px</b>
              </span>
              <span>
                Y: <b>{hudInfo.y}px</b>
              </span>
            </>
          )}
          <span>
            W: <b>{hudInfo.w}px</b>
          </span>
          <span>
            H: <b>{hudInfo.h}px</b>
          </span>
          {hudInfo.angle !== 0 && (
            <span>
              ∠ <b>{hudInfo.isSnapped ? hudInfo.angle : (typeof hudInfo.angle === 'number' ? hudInfo.angle.toFixed(2) : hudInfo.angle)}°</b>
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
