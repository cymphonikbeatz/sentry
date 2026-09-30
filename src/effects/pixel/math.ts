/**
 * Sentry Pixel & Quantization Mathematical Utilities (Phase 6)
 *
 * GL-independent reference functions and algorithms for:
 * - Bayer matrix generation (2x2, 4x4, 8x8)
 * - Ordered dithering calculations
 * - Posterization level quantization
 * - Heatmap color ramp evaluation
 * - Pointillism and stippling jitter hashing
 */

/**
 * Recursively generates an unnormalized NxN Bayer matrix (N must be a power of 2, e.g., 2, 4, 8).
 * Values range from 0 to N*N - 1.
 */
export function generateBayerMatrix(size: number): number[][] {
  if (size <= 1) {
    return [[0]];
  }
  if (size === 2) {
    return [
      [0, 2],
      [3, 1],
    ];
  }

  const halfSize = size / 2;
  const sub = generateBayerMatrix(halfSize);
  const matrix: number[][] = Array.from({ length: size }, () => new Array(size).fill(0));

  for (let r = 0; r < halfSize; r++) {
    for (let c = 0; c < halfSize; c++) {
      const val = sub[r][c];
      matrix[r][c] = 4 * val;
      matrix[r][c + halfSize] = 4 * val + 2;
      matrix[r + halfSize][c] = 4 * val + 3;
      matrix[r + halfSize][c + halfSize] = 4 * val + 1;
    }
  }

  return matrix;
}

/**
 * Returns a flattened Float32Array of normalized Bayer thresholds [0..1]
 * for a given matrix size (2, 4, or 8).
 * Normalization: (value + 0.5) / (size * size) ensures symmetric thresholding without bias.
 */
export function getNormalizedBayerData(size: 2 | 4 | 8): Float32Array {
  const m = generateBayerMatrix(size);
  const total = size * size;
  const flat = new Float32Array(total);
  let idx = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      flat[idx++] = (m[r][c] + 0.5) / total;
    }
  }
  return flat;
}

/**
 * Computes ordered Bayer dither value for a pixel coordinate (x, y) given matrix size.
 */
export function getBayerThreshold(x: number, y: number, size: 2 | 4 | 8): number {
  const m = generateBayerMatrix(size);
  const r = Math.floor(Math.abs(y)) % size;
  const c = Math.floor(Math.abs(x)) % size;
  return (m[r][c] + 0.5) / (size * size);
}

/**
 * Quantizes a scalar value [0..1] into `levels` discrete steps.
 * When levels <= 1, returns 0.
 * For levels = 2, returns either 0.0 or 1.0 (1-bit).
 * Formula: round(value * (levels - 1)) / (levels - 1)
 */
export function posterizeLevel(value: number, levels: number): number {
  if (levels <= 1) return 0;
  const clamped = Math.max(0.0, Math.min(1.0, value));
  return Math.round(clamped * (levels - 1)) / (levels - 1);
}

/**
 * Quantizes an RGB color [0..1] per channel into `levels` discrete steps.
 */
export function posterizeRgb(
  rgb: readonly [number, number, number],
  levels: number
): [number, number, number] {
  return [
    posterizeLevel(rgb[0], levels),
    posterizeLevel(rgb[1], levels),
    posterizeLevel(rgb[2], levels),
  ];
}

/**
 * Evaluates ordered dither for a value [0..1] with bit depth (1 to 8 bits).
 * Levels = 2^bits. Dither spreads the quantization error across adjacent pixels.
 */
export function orderedDitherValue(
  value: number,
  x: number,
  y: number,
  size: 2 | 4 | 8,
  bitDepth: number = 1
): number {
  const clamped = Math.max(0.0, Math.min(1.0, value));
  const levels = Math.max(2, Math.pow(2, Math.max(1, Math.min(8, Math.round(bitDepth)))));
  const threshold = getBayerThreshold(x, y, size);

  // Scaled value in [0, levels - 1]
  const scaled = clamped * (levels - 1);
  const base = Math.floor(scaled);
  const frac = scaled - base;

  const step = frac >= threshold ? 1 : 0;
  return Math.min(levels - 1, base + step) / (levels - 1);
}

/**
 * Color stop definition for heatmap color ramps.
 */
export interface HeatmapColorStop {
  readonly position: number; // 0.0 .. 1.0
  readonly r: number;        // 0.0 .. 1.0
  readonly g: number;        // 0.0 .. 1.0
  readonly b: number;        // 0.0 .. 1.0
}

/**
 * Default Thermal Camera Heatmap stops (Deep Blue -> Cyan -> Green -> Yellow -> Red -> White).
 */
export const DEFAULT_THERMAL_STOPS: readonly HeatmapColorStop[] = [
  { position: 0.0, r: 0.0, g: 0.0, b: 0.5 },   // Dark Blue
  { position: 0.2, r: 0.0, g: 0.5, b: 1.0 },   // Cyan
  { position: 0.4, r: 0.0, g: 0.8, b: 0.2 },   // Green
  { position: 0.7, r: 1.0, g: 0.8, b: 0.0 },   // Yellow
  { position: 0.9, r: 0.9, g: 0.1, b: 0.0 },   // Red
  { position: 1.0, r: 1.0, g: 1.0, b: 1.0 },   // White
];

/**
 * Evaluates a multi-stop color ramp at position t [0..1].
 */
export function evaluateHeatmapRamp(
  t: number,
  stops: readonly HeatmapColorStop[] = DEFAULT_THERMAL_STOPS
): [number, number, number] {
  if (stops.length === 0) return [0, 0, 0];
  if (stops.length === 1) return [stops[0].r, stops[0].g, stops[0].b];

  const clampedT = Math.max(0.0, Math.min(1.0, t));

  if (clampedT <= stops[0].position) {
    return [stops[0].r, stops[0].g, stops[0].b];
  }
  if (clampedT >= stops[stops.length - 1].position) {
    const last = stops[stops.length - 1];
    return [last.r, last.g, last.b];
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (clampedT >= s0.position && clampedT <= s1.position) {
      const span = s1.position - s0.position;
      const factor = span > 0.00001 ? (clampedT - s0.position) / span : 0;
      return [
        s0.r + (s1.r - s0.r) * factor,
        s0.g + (s1.g - s0.g) * factor,
        s0.b + (s1.b - s0.b) * factor,
      ];
    }
  }

  const last = stops[stops.length - 1];
  return [last.r, last.g, last.b];
}

/**
 * 2D Integer Hash for procedural dot jitter and stippling (matches Grain's PCG/Hash).
 */
export function hash2d(x: number, y: number, seed: number = 0): number {
  let h = (Math.imul(x, 0x1b873593) ^ Math.imul(y, 0x85ebca6b) ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
