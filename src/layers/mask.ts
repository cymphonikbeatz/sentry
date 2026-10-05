/**
 * Sentry Layer Masking Engine (Phase 4 Task 1)
 *
 * Implements single-channel (R8) mask raster operations at full export resolution.
 * Supports round brush painting with hardness/flow, image mask luminance conversion,
 * inversion, and deterministic downsampling for interactive proxy rendering.
 */

import { LayerMask } from './types';
import { generateId } from './ops';

/**
 * Creates a new LayerMask initialized to white (255 = fully opaque/reveal)
 * or black (0 = fully hidden).
 */
export function createEmptyMask(
  width: number,
  height: number,
  initialValue: number = 255
): LayerMask {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const data = new Uint8Array(w * h);
  if (initialValue !== 0) {
    data.fill(initialValue & 0xff);
  }
  return {
    id: generateId(),
    enabled: true,
    inverted: false,
    width: w,
    height: h,
    data,
  };
}

/**
 * Deep-clones a LayerMask with an independent Uint8Array copy.
 */
export function cloneMask(mask: LayerMask): LayerMask {
  return {
    ...mask,
    data: new Uint8Array(mask.data),
  };
}

/**
 * Inverts the mask enabled state or inverted polarity.
 */
export function toggleMaskInverted(mask: LayerMask): LayerMask {
  return {
    ...mask,
    inverted: !mask.inverted,
  };
}

export function toggleMaskEnabled(mask: LayerMask): LayerMask {
  return {
    ...mask,
    enabled: !mask.enabled,
  };
}

export function setMaskDensity(mask: LayerMask, density: number): LayerMask {
  return {
    ...mask,
    density: Math.max(0, Math.min(1, density)),
  };
}

export function setMaskFeather(mask: LayerMask, feather: number): LayerMask {
  return {
    ...mask,
    feather: Math.max(0, Math.min(100, feather)),
  };
}

export function toggleMaskIsolated(mask: LayerMask): LayerMask {
  return {
    ...mask,
    isolated: !mask.isolated,
  };
}

export function toggleMaskLinked(mask: LayerMask): LayerMask {
  return {
    ...mask,
    linked: mask.linked === undefined ? false : !mask.linked,
  };
}

/**
 * Converts an RGBA image into an R8 grayscale luminance mask.
 * Luminance = 0.2126 * R + 0.7152 * G + 0.0722 * B.
 */
export function createMaskFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  srcWidth: number,
  srcHeight: number,
  targetWidth: number = srcWidth,
  targetHeight: number = srcHeight
): LayerMask {
  const mask = createEmptyMask(targetWidth, targetHeight, 255);
  const out = mask.data;

  // Bilinear sampling from source image to target resolution
  for (let y = 0; y < targetHeight; y++) {
    const srcY = ((y + 0.5) / targetHeight) * srcHeight - 0.5;
    const y0 = Math.max(0, Math.min(srcHeight - 1, Math.floor(srcY)));
    const y1 = Math.max(0, Math.min(srcHeight - 1, y0 + 1));
    const fy = srcY - y0;

    for (let x = 0; x < targetWidth; x++) {
      const srcX = ((x + 0.5) / targetWidth) * srcWidth - 0.5;
      const x0 = Math.max(0, Math.min(srcWidth - 1, Math.floor(srcX)));
      const x1 = Math.max(0, Math.min(srcWidth - 1, x0 + 1));
      const fx = srcX - x0;

      const idx00 = (y0 * srcWidth + x0) * 4;
      const idx10 = (y0 * srcWidth + x1) * 4;
      const idx01 = (y1 * srcWidth + x0) * 4;
      const idx11 = (y1 * srcWidth + x1) * 4;

      const lum00 = 0.2126 * rgba[idx00] + 0.7152 * rgba[idx00 + 1] + 0.0722 * rgba[idx00 + 2];
      const lum10 = 0.2126 * rgba[idx10] + 0.7152 * rgba[idx10 + 1] + 0.0722 * rgba[idx10 + 2];
      const lum01 = 0.2126 * rgba[idx01] + 0.7152 * rgba[idx01 + 1] + 0.0722 * rgba[idx01 + 2];
      const lum11 = 0.2126 * rgba[idx11] + 0.7152 * rgba[idx11 + 1] + 0.0722 * rgba[idx11 + 2];

      const top = lum00 * (1 - fx) + lum10 * fx;
      const bottom = lum01 * (1 - fx) + lum11 * fx;
      const lum = top * (1 - fy) + bottom * fy;

      out[y * targetWidth + x] = Math.max(0, Math.min(255, Math.round(lum)));
    }
  }

  return mask;
}

export interface BrushParams {
  size: number;     // Diameter in export pixels
  hardness: number; // 0.0 (fully feathered) .. 1.0 (crisp edge)
  flow: number;     // 0.0 .. 1.0 opacity contribution per stamp
  isReveal: boolean;// true = reveal (paint white 255), false = hide (paint black 0)
}

/**
 * Stamps a round feathered brush circle into the R8 mask buffer.
 */
function stampBrushCircle(
  data: Uint8Array,
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  radius: number,
  hardness: number,
  flow: number,
  isReveal: boolean
): void {
  const minX = Math.max(0, Math.floor(centerX - radius));
  const maxX = Math.min(width - 1, Math.ceil(centerX + radius));
  const minY = Math.max(0, Math.floor(centerY - radius));
  const maxY = Math.min(height - 1, Math.ceil(centerY + radius));

  const radSq = radius * radius;
  // Hardness threshold: inner radius where opacity is 100%
  const innerRadius = radius * Math.max(0.01, Math.min(0.999, hardness));
  const featherDist = radius - innerRadius;

  for (let y = minY; y <= maxY; y++) {
    const dy = y - centerY;
    const dySq = dy * dy;
    const rowOffset = y * width;

    for (let x = minX; x <= maxX; x++) {
      const dx = x - centerX;
      const distSq = dx * dx + dySq;
      if (distSq > radSq) continue;

      const dist = Math.sqrt(distSq);
      let stampAlpha = flow;

      if (dist > innerRadius) {
        // Feathered falloff (smooth cosine/hermite)
        const t = (dist - innerRadius) / featherDist;
        const falloff = 0.5 * (1.0 + Math.cos(Math.PI * t));
        stampAlpha = flow * falloff;
      }

      const idx = rowOffset + x;
      const current = data[idx];

      if (isReveal) {
        // Paint towards 255
        const next = current + Math.round((255 - current) * stampAlpha);
        data[idx] = Math.min(255, next);
      } else {
        // Paint towards 0
        const next = current - Math.round(current * stampAlpha);
        data[idx] = Math.max(0, next);
      }
    }
  }
}

/**
 * Paints a continuous stroke between two points (x0, y0) and (x1, y1)
 * with stamp spacing at 20% of radius to prevent scalloping.
 */
export function paintStrokeSegment(
  mask: LayerMask,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  sizeOrBrush: number | BrushParams,
  hardness?: number,
  flow?: number,
  isReveal?: boolean
): void {
  const brush: BrushParams =
    typeof sizeOrBrush === 'object'
      ? sizeOrBrush
      : {
          size: sizeOrBrush,
          hardness: hardness ?? 0.8,
          flow: flow ?? 1.0,
          isReveal: isReveal ?? false,
        };

  const radius = Math.max(1, brush.size / 2.0);
  const step = Math.max(1.0, radius * 0.25);

  const dx = x1 - x0;
  const dy = y1 - y0;
  const distance = Math.hypot(dx, dy);

  if (distance === 0) {
    stampBrushCircle(
      mask.data,
      mask.width,
      mask.height,
      x0,
      y0,
      radius,
      brush.hardness,
      brush.flow,
      brush.isReveal
    );
    return;
  }

  const steps = Math.ceil(distance / step);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    stampBrushCircle(
      mask.data,
      mask.width,
      mask.height,
      x,
      y,
      radius,
      brush.hardness,
      brush.flow,
      brush.isReveal
    );
  }
}

/**
 * Downsamples an export-resolution mask to a target proxy resolution.
 * Preserves high-frequency paint detail without pixelation or aliasing.
 */
export function downsampleMask(
  mask: LayerMask,
  proxyWidth: number,
  proxyHeight: number
): Uint8Array {
  const srcW = mask.width;
  const srcH = mask.height;
  const dstW = Math.max(1, Math.round(proxyWidth));
  const dstH = Math.max(1, Math.round(proxyHeight));

  if (srcW === dstW && srcH === dstH) {
    return new Uint8Array(mask.data);
  }

  const out = new Uint8Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  // Box-filter downsampling for accurate area luminance preservation
  for (let py = 0; py < dstH; py++) {
    const srcY0 = Math.floor(py * scaleY);
    const srcY1 = Math.min(srcH, Math.ceil((py + 1) * scaleY));

    for (let px = 0; px < dstW; px++) {
      const srcX0 = Math.floor(px * scaleX);
      const srcX1 = Math.min(srcW, Math.ceil((px + 1) * scaleX));

      let sum = 0;
      let count = 0;

      for (let y = srcY0; y < srcY1; y++) {
        const row = y * srcW;
        for (let x = srcX0; x < srcX1; x++) {
          sum += mask.data[row + x];
          count++;
        }
      }

      out[py * dstW + px] = count > 0 ? Math.round(sum / count) : 255;
    }
  }

  return out;
}
