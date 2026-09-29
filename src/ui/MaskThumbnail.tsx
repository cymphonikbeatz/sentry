import React, { useRef, useEffect } from 'react';
import { LayerMask } from '../layers/types';

export const MaskThumbnail: React.FC<{ mask: LayerMask }> = ({ mask }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 18;
    const h = 18;
    const imgData = ctx.createImageData(w, h);
    const stepX = mask.width / w;
    const stepY = mask.height / h;

    for (let y = 0; y < h; y++) {
      const srcY = Math.min(mask.height - 1, Math.floor(y * stepY));
      const rowOffset = srcY * mask.width;
      for (let x = 0; x < w; x++) {
        const srcX = Math.min(mask.width - 1, Math.floor(x * stepX));
        const val = mask.data[rowOffset + srcX];
        const displayVal = mask.inverted ? 255 - val : val;
        const i = (y * w + x) * 4;
        imgData.data[i] = displayVal;
        imgData.data[i + 1] = displayVal;
        imgData.data[i + 2] = displayVal;
        imgData.data[i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }, [mask.data, mask.width, mask.height, mask.inverted]);

  return <canvas ref={canvasRef} width={18} height={18} className="mask-thumb-canvas" />;
};
