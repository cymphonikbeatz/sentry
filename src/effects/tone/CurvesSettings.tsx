import React, { useState, useRef, useMemo } from 'react';
import { CurvesParams, CurvePoint } from '../../layers/types';
import { createMonotonicSpline } from './curves';
import { layerStore } from '../../layers/store';

export interface CurvesEditorProps {
  params: CurvesParams;
  onChange: (params: CurvesParams) => void;
}

export type CurvesChannel = 'master' | 'red' | 'green' | 'blue';

export const CurvesEditor: React.FC<CurvesEditorProps> = ({ params, onChange }) => {
  const [channel, setChannel] = useState<CurvesChannel>('master');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingIdxRef = useRef<number | null>(null);

  const points = params[channel] || [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];

  const channelConfig: Record<CurvesChannel, { label: string; color: string }> = {
    master: { label: 'RGB', color: '#edf2f7' },
    red: { label: 'Red', color: '#ef4444' },
    green: { label: 'Green', color: '#22c55e' },
    blue: { label: 'Blue', color: '#3b82f6' },
  };

  const activeColor = channelConfig[channel].color;

  const spline = useMemo(() => createMonotonicSpline(points), [points]);

  const pathData = useMemo(() => {
    const segments: string[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      const y = Math.max(0, Math.min(1, spline(x)));
      const px = x * 200;
      const py = 200 - y * 200;
      if (i === 0) segments.push(`M ${px.toFixed(1)} ${py.toFixed(1)}`);
      else segments.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    return segments.join(' ');
  }, [spline]);

  const commitPoints = (nextPoints: readonly CurvePoint[]) => {
    const sorted = [...nextPoints].sort((a, b) => a.x - b.x);
    onChange({
      ...params,
      [channel]: sorted,
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));

    const thresholdNorm = 14 / rect.width;
    let foundIdx = -1;
    let minDist = Infinity;
    points.forEach((p, idx) => {
      const d = Math.hypot(p.x - nx, p.y - ny);
      if (d < thresholdNorm && d < minDist) {
        minDist = d;
        foundIdx = idx;
      }
    });

    if (foundIdx !== -1) {
      setSelectedIdx(foundIdx);
      draggingIdxRef.current = foundIdx;
    } else {
      const newPoint: CurvePoint = {
        x: parseFloat(nx.toFixed(3)),
        y: parseFloat(ny.toFixed(3)),
      };
      const next = [...points, newPoint].sort((a, b) => a.x - b.x);
      const newIdx = next.findIndex((p) => p === newPoint);
      setSelectedIdx(newIdx);
      draggingIdxRef.current = newIdx;
      commitPoints(next);
    }

    layerStore.beginTransaction();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const dragIdx = draggingIdxRef.current;
    if (dragIdx === null || !svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    let nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    let ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));

    const next = [...points];

    if (dragIdx === 0 && next[0].x === 0) {
      nx = 0;
    } else if (dragIdx === points.length - 1 && next[points.length - 1].x === 1) {
      nx = 1;
    } else {
      const prevX = next[dragIdx - 1]?.x ?? 0;
      const nextX = next[dragIdx + 1]?.x ?? 1;
      nx = Math.max(prevX + 0.01, Math.min(nextX - 0.01, nx));
    }

    next[dragIdx] = {
      x: parseFloat(nx.toFixed(3)),
      y: parseFloat(ny.toFixed(3)),
    };

    commitPoints(next);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggingIdxRef.current !== null) {
      draggingIdxRef.current = null;
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {}
      layerStore.commit();
    }
  };

  const handlePointDoubleClick = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx === 0 || idx === points.length - 1) return;
    const next = points.filter((_, i) => i !== idx);
    setSelectedIdx(null);
    commitPoints(next);
  };

  const handleResetChannel = () => {
    setSelectedIdx(null);
    commitPoints([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
  };

  const selectedPoint = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;

  return (
    <div className="curves-editor-container" data-testid="curves-editor">
      <div className="curves-channel-bar">
        {(Object.keys(channelConfig) as CurvesChannel[]).map((ch) => (
          <button
            key={ch}
            type="button"
            className={`curves-channel-btn ${channel === ch ? 'active' : ''}`}
            style={{ color: channel === ch ? channelConfig[ch].color : 'var(--text-secondary)' }}
            onClick={() => {
              setChannel(ch);
              setSelectedIdx(null);
            }}
            data-testid={`curves-channel-${ch}`}
          >
            {channelConfig[ch].label}
          </button>
        ))}
      </div>

      <div className="curves-canvas-wrap">
        <svg
          ref={svgRef}
          viewBox="0 0 200 200"
          className="curves-svg"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          data-testid="curves-svg"
        >
          {/* Grid lines (25%, 50%, 75%) */}
          <line x1="50" y1="0" x2="50" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="100" y1="0" x2="100" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="150" y1="0" x2="150" y2="200" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="50" x2="200" y2="50" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="100" x2="200" y2="100" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="0" y1="150" x2="200" y2="150" stroke="var(--border-color)" strokeWidth="1" strokeDasharray="2 2" />

          {/* Identity Diagonal Reference */}
          <line x1="0" y1="200" x2="200" y2="0" stroke="var(--border-elevated)" strokeWidth="1" strokeDasharray="3 3" />

          {/* Spline Path */}
          <path d={pathData} fill="none" stroke={activeColor} strokeWidth="2" />

          {/* Control Points */}
          {points.map((p, idx) => {
            const cx = p.x * 200;
            const cy = 200 - p.y * 200;
            const isSelected = selectedIdx === idx;
            return (
              <g key={idx} onDoubleClick={(e) => handlePointDoubleClick(idx, e)}>
                {isSelected && (
                  <circle cx={cx} cy={cy} r="7" fill="none" stroke={activeColor} strokeWidth="1.5" opacity="0.6" />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r="4.5"
                  fill={isSelected ? activeColor : 'var(--bg-panel)'}
                  stroke={activeColor}
                  strokeWidth="2"
                  style={{ cursor: idx === 0 || idx === points.length - 1 ? 'ns-resize' : 'move' }}
                  data-testid={`curve-point-${channel}-${idx}`}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="curves-info-row">
        {selectedPoint ? (
          <div className="curves-coords">
            <span className="curves-coord-item">
              <label>In:</label>
              <input
                type="number"
                min="0"
                max="255"
                value={Math.round(selectedPoint.x * 255)}
                disabled={selectedIdx === 0 || selectedIdx === points.length - 1}
                className="curves-coord-input"
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, parseInt(e.target.value) || 0)) / 255;
                  if (selectedIdx === null) return;
                  const next = [...points];
                  next[selectedIdx] = { ...next[selectedIdx], x: val };
                  commitPoints(next);
                }}
                data-testid="curves-input"
              />
            </span>
            <span className="curves-coord-item">
              <label>Out:</label>
              <input
                type="number"
                min="0"
                max="255"
                value={Math.round(selectedPoint.y * 255)}
                className="curves-coord-input"
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, parseInt(e.target.value) || 0)) / 255;
                  if (selectedIdx === null) return;
                  const next = [...points];
                  next[selectedIdx] = { ...next[selectedIdx], y: val };
                  commitPoints(next);
                }}
                data-testid="curves-output"
              />
            </span>
          </div>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>Click curve to add point</span>
        )}

        <button
          type="button"
          className="curves-reset-btn"
          onClick={handleResetChannel}
          title={`Reset ${channelConfig[channel].label} channel`}
          data-testid="curves-reset-channel"
        >
          Reset Channel
        </button>
      </div>
    </div>
  );
};

export const CurvesSettings: React.FC<{
  layer?: any;
  params: CurvesParams;
  onChange: (params: CurvesParams) => void;
}> = ({ params, onChange }) => {
  return <CurvesEditor params={params} onChange={onChange} />;
};

export default CurvesSettings;
