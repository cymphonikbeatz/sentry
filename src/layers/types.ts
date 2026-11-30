/**
 * Sentry Layer Engine - Core Data Types (Phase 2 & Phase 3)
 *
 * Pure TypeScript definitions with strict types, discriminated unions for effect params,
 * and zero GL/React dependencies.
 */

export type BlendMode =
  | 'Normal'
  | 'Multiply'
  | 'Screen'
  | 'Overlay'
  | 'Lighten'
  | 'Soft Light';

export type BlendSpace = 'perceptual' | 'linear';

export interface LineSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface ExposureParams {
  readonly kind: 'exposure';
  readonly ev: number; // Exposure Value EV slider (-5.0 to +5.0, default 0.0)
}

export interface SolidColorParams {
  readonly kind: 'solid_color';
  readonly color: string; // Hex color code e.g. '#ff8a4c'
}

export interface ImageParams {
  readonly kind: 'image';
}

export interface SplitToneParams {
  readonly kind: 'split_tone';
  readonly shadowColor: string; // default '#1c3a5e'
  readonly highlightColor: string; // default '#ff7a3d'
  readonly shadowStrength: number; // 0..1, default 0.42
  readonly highlightStrength: number; // 0..1, default 0.48
  readonly fade: number; // 0..1, default 0.18
}

export interface BloomParams {
  readonly kind: 'bloom';
  readonly threshold: number; // 0..1, default 0.62
  readonly softKnee: number; // 0..1, default 0.5
  readonly strength: number; // 0..2, default 0.55
  readonly spread: number; // normalized spatial, default 0.033 (approx 30/900)
}

export interface SoftFocusParams {
  readonly kind: 'soft_focus';
  readonly radius: number; // normalized spatial, default 0.028 (approx 25/900)
  readonly mix: number; // 0..1, default 0.25
}

export interface FringingParams {
  readonly kind: 'fringing';
  readonly amount: number; // normalized spatial, default 0.0022 (approx 2/900)
  readonly mode: 'horizontal' | 'radial'; // default 'horizontal'
}

export interface VignetteParams {
  readonly kind: 'vignette';
  readonly strength: number; // 0..1, default 0.38
  readonly size: number; // 0..1, default 0.72
  readonly feather: number; // 0..1, default 0.47
  readonly centerX?: number; // 0..1, default 0.5
  readonly centerY?: number; // 0..1, default 0.5
}

export interface GrainParams {
  readonly kind: 'grain';
  readonly amount: number; // 0..1, default 0.45
  readonly size: number; // normalized, default 0.002 (reference 2px at 1000px)
  readonly seed: number; // integer
  readonly luminanceResponse: number; // 0..1, default 0.5
}

export interface LightStreakParams {
  readonly kind: 'light_streak';
  readonly line: LineSegment; // default { x1: 0.2, y1: 0.5, x2: 0.8, y2: 0.5 }
  readonly color: string; // default '#ffcf8a'
  readonly intensity: number; // 0..1, default 0.7
  readonly width: number; // normalized spatial, default 0.022 (approx 20/900)
  readonly softness: number; // normalized spatial, default 0.028 (approx 25/900)
}

export interface ImageLayerParams {
  readonly kind: 'image_layer';
  readonly imageAssetId?: string;
  readonly scale: number; // default 1.0
  readonly scaleX?: number; // default 1.0 (non-uniform scale factor)
  readonly scaleY?: number; // default 1.0 (non-uniform scale factor)
  readonly offsetX: number; // default 0.0 (-1.0 .. 1.0 normalized or beyond)
  readonly offsetY: number; // default 0.0 (-1.0 .. 1.0 normalized or beyond)
  readonly rotation: number; // degrees, default 0 (0 .. 360)
  readonly fit?: 'cover' | 'contain' | 'none'; // default 'none' (preserves intrinsic aspect ratio)
  readonly flipH?: boolean; // default false
  readonly flipV?: boolean; // default false
  readonly maintainAspectRatio?: boolean; // default true
}

export interface CurvePoint {
  readonly x: number; // 0.0 .. 1.0
  readonly y: number; // 0.0 .. 1.0
}

export interface CurvesParams {
  readonly kind: 'curves';
  readonly master: readonly CurvePoint[];
  readonly red: readonly CurvePoint[];
  readonly green: readonly CurvePoint[];
  readonly blue: readonly CurvePoint[];
}

export interface HslParams {
  readonly kind: 'hsl';
  readonly hue: number;        // -180 .. 180 degrees
  readonly saturation: number; // -100 .. 100 percent
  readonly lightness: number;  // -100 .. 100 percent
}

export interface WhiteBalanceParams {
  readonly kind: 'white_balance';
  readonly temperature: number; // 2000 .. 12000 Kelvin (neutral = 6500)
  readonly tint: number;        // -100 .. 100 (green to magenta)
}

export interface GaussianBlurParams {
  readonly kind: 'gaussian_blur';
  readonly radius: number; // Blur radius in pixels
}

export interface SharpenParams {
  readonly kind: 'sharpen';
  readonly amount: number;    // 0.0 .. 5.0
  readonly radius: number;    // 0.5 .. 10.0
  readonly threshold: number; // 0.0 .. 0.2
}

export interface DustAndScratchesParams {
  readonly kind: 'dust_and_scratches';
  readonly dustDensity: number;    // 0 .. 100
  readonly dustSize: number;       // 0.5 .. 5.0
  readonly scratchCount: number;   // 0 .. 50
  readonly scratchWidth: number;   // 0.5 .. 4.0
  readonly scratchJitter: number;  // 0.0 .. 1.0
  readonly seed: number;
}

export interface LightLeaksParams {
  readonly kind: 'light_leaks';
  readonly color: string;     // Hex e.g. '#ff8030'
  readonly intensity: number; // 0.0 .. 2.0
  readonly position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  readonly spread: number;    // 0.2 .. 2.0
}

export interface PaperTextureParams {
  readonly kind: 'paper_texture';
  readonly strength: number; // 0.0 .. 1.0
  readonly scale: number;    // 0.5 .. 5.0
  readonly fiberAngle: number; // 0 .. 180 degrees
}

export interface AsciiParams {
  readonly kind: 'ascii';
  readonly cellSize: number; // normalized spatial, default 0.015 (approx 14px on 900px)
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#ffffff'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
  readonly invert: boolean; // default false
}

export interface BinaryCodeParams {
  readonly kind: 'binary_code';
  readonly cellSize: number; // normalized spatial, default 0.015
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#00ff66'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
  readonly density: number; // 0.1 .. 2.0, default 1.0
}

export interface HexDumpParams {
  readonly kind: 'hex_dump';
  readonly cellSize: number; // normalized spatial, default 0.020
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#38bdf8'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
}

export interface BrailleParams {
  readonly kind: 'braille';
  readonly cellSize: number; // normalized spatial, default 0.018
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#ffffff'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
  readonly threshold: number; // 0.1 .. 0.9, default 0.5
  readonly invert: boolean; // default false
}

export interface EmojiParams {
  readonly kind: 'emoji';
  readonly cellSize: number; // normalized spatial, default 0.024
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#ffffff'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default true
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
}

export interface MorseCodeParams {
  readonly kind: 'morse_code';
  readonly cellSize: number; // normalized spatial, default 0.020
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#fbbf24'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
}

export interface MatrixRainParams {
  readonly kind: 'matrix_rain';
  readonly cellSize: number; // normalized spatial, default 0.016
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#00ff66'
  readonly headColor: string; // Hex, default '#d1fae5'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
  readonly speed: number; // 0.2 .. 5.0, default 1.5
  readonly tailLength: number; // 4 .. 32, default 12
}

export interface TypewriterParams {
  readonly kind: 'typewriter';
  readonly cellSize: number; // normalized spatial, default 0.016
  readonly characterOpacity: number; // 0.0 .. 1.0, default 1.0
  readonly color: string; // Hex, default '#ffffff'
  readonly backgroundColor: string; // Hex, default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly drawBackground: boolean; // default false
  readonly backgroundBlur: number; // 0 .. 50px, default 0
  readonly speed: number; // 0.0 .. 5.0, default 0.0 (0 = paused/manual scrub)
  readonly progress: number; // 0.0 .. 1.0, default 1.0
  readonly showCursor: boolean; // default true
}

export interface DitheringParams {
  readonly kind: 'dithering';
  readonly matrixSize: '2x2' | '4x4' | '8x8';
  readonly bitDepth: number; // 1 .. 8, default 1
  readonly pixelSize: number; // 1 .. 8 px, default 1
  readonly preserveColors: boolean; // default false
  readonly color: string; // default '#ffffff'
  readonly backgroundColor: string; // default '#000000'
}

export interface HalftoneParams {
  readonly kind: 'halftone';
  readonly shape?: 'dot' | 'line' | 'cross'; // default 'dot'
  readonly cellSize: number; // normalized spatial, default 0.015
  readonly angle: number; // 0 .. 90 degrees, default 45
  readonly dotColor: string; // default '#000000'
  readonly backgroundColor: string; // default '#ffffff'
  readonly preserveColors: boolean; // default false
  readonly cmykMode: boolean; // default false
}

export interface DotsParams {
  readonly kind: 'dots';
  readonly cellSize: number; // normalized spatial, default 0.015
  readonly radius: number; // 0.1 .. 1.0, default 0.75
  readonly dotColor: string; // default '#ffffff'
  readonly backgroundColor: string; // default '#0b1017'
  readonly preserveColors: boolean; // default false
  readonly invert: boolean; // default false
}

export interface PixelateParams {
  readonly kind: 'pixelate';
  readonly cellSize: number; // normalized spatial, default 0.015
}

export interface ThresholdParams {
  readonly kind: 'threshold';
  readonly threshold: number; // 0.0 .. 1.0, default 0.5
  readonly color: string; // default '#ffffff'
  readonly backgroundColor: string; // default '#000000'
  readonly invert: boolean; // default false
}

export interface StipplingParams {
  readonly kind: 'stippling';
  readonly cellSize: number; // normalized spatial, default 0.015
  readonly density: number; // 0.2 .. 3.0, default 1.0
  readonly dotSize: number; // 0.5 .. 3.0, default 1.2
  readonly jitter: number; // 0.0 .. 1.0, default 0.6
  readonly dotColor: string; // default '#000000'
  readonly backgroundColor: string; // default '#ffffff'
  readonly invert: boolean; // default false
}

export interface HeatmapParams {
  readonly kind: 'heatmap';
  readonly scheme: 'thermal' | 'iron' | 'rainbow' | 'grayscale';
  readonly rangeMin: number; // 0.0 .. 0.5, default 0.0
  readonly rangeMax: number; // 0.5 .. 1.0, default 1.0
  readonly invert: boolean; // default false
}

export interface RisographParams {
  readonly kind: 'risograph';
  readonly inkColor1: string; // default '#ff385c'
  readonly inkColor2: string; // default '#0072ce'
  readonly paperColor: string; // default '#fbf9f5'
  readonly registrationShift: number; // 0.0 .. 15.0 px, default 3.0
  readonly registrationAngle: number; // 0 .. 360 deg, default 45
  readonly posterizeLevels: number; // 2 .. 6, default 3
  readonly grainIntensity: number; // 0.0 .. 1.0, default 0.35
}

export interface PointillismParams {
  readonly kind: 'pointillism';
  readonly cellSize: number; // normalized spatial, default 0.016
  readonly dotScale: number; // 0.5 .. 2.5, default 1.2
  readonly jitter: number; // 0.0 .. 1.0, default 0.5
  readonly canvasColor: string; // default '#f8f5ee'
  readonly density: number; // 0.5 .. 2.0, default 1.0
}

export interface RgbSplitParams {
  readonly kind: 'rgb_split';
  readonly amount: number; // normalized spatial, default 0.02
  readonly angle: number; // 0 .. 360 degrees, default 0
  readonly mode: 'directional' | 'radial'; // default 'directional'
  readonly lumaProtection: number; // 0.0 .. 1.0, default 0.0
}

export interface ScanlinesParams {
  readonly kind: 'scanlines';
  readonly count: number; // 50 .. 1000, default 300
  readonly intensity: number; // 0.0 .. 1.0, default 0.4
  readonly beamSharpness: number; // 0.1 .. 3.0, default 1.2
  readonly curvature: number; // 0.0 .. 0.5, default 0.05
  readonly vignette: number; // 0.0 .. 1.0, default 0.25
}

export interface VhsParams {
  readonly kind: 'vhs';
  readonly jitter: number; // 0.0 .. 1.0, default 0.35
  readonly colorBleed: number; // 0.0 .. 1.0, default 0.5
  readonly tapeNoise: number; // 0.0 .. 1.0, default 0.3
  readonly headSwitching: number; // 0.0 .. 1.0, default 0.4
  readonly seed: number; // integer seed
}

export interface BlockGlitchParams {
  readonly kind: 'block_glitch';
  readonly blockSize: number; // normalized spatial, default 0.05
  readonly corruption: number; // 0.0 .. 1.0, default 0.35
  readonly displacement: number; // normalized spatial, default 0.08
  readonly colorDrift: number; // 0.0 .. 1.0, default 0.4
  readonly seed: number; // integer seed
}

export type LayerParams =
  | ExposureParams
  | SolidColorParams
  | ImageParams
  | SplitToneParams
  | BloomParams
  | SoftFocusParams
  | FringingParams
  | VignetteParams
  | GrainParams
  | LightStreakParams
  | ImageLayerParams
  | CurvesParams
  | HslParams
  | WhiteBalanceParams
  | GaussianBlurParams
  | SharpenParams
  | DustAndScratchesParams
  | LightLeaksParams
  | PaperTextureParams
  | AsciiParams
  | BinaryCodeParams
  | HexDumpParams
  | BrailleParams
  | EmojiParams
  | MorseCodeParams
  | MatrixRainParams
  | TypewriterParams
  | DitheringParams
  | HalftoneParams
  | DotsParams
  | PixelateParams
  | ThresholdParams
  | StipplingParams
  | HeatmapParams
  | RisographParams
  | PointillismParams
  | RgbSplitParams
  | ScanlinesParams
  | VhsParams
  | BlockGlitchParams;

/**
 * Returns true if a layer is a "live" animated layer that requires
 * a per-frame render loop while visible.
 */
export function isLiveLayer(layer: Layer): boolean {
  if (!layer.visible) return false;
  const kind = layer.params.kind;
  if (kind === 'matrix_rain') return true;
  if (kind === 'typewriter') {
    // Typewriter is live when animated (speed > 0)
    return (layer.params as TypewriterParams).speed > 0;
  }
  return false;
}

export interface LayerMask {
  readonly id: string;
  readonly enabled: boolean;
  readonly inverted: boolean;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array; // R8 grayscale data: 0 = hide/black, 255 = reveal/white
  readonly density?: number; // 0.0 .. 1.0 (default 1.0)
  readonly feather?: number; // 0 .. 100 pixels (default 0)
  readonly linked?: boolean; // default true (transforms with layer)
  readonly isolated?: boolean; // default false (view mask in isolation on canvas)
}

export interface Layer {
  readonly id: string; // Stable UUID
  readonly type: 'image' | 'effect' | 'image_layer';
  readonly effectId?: string;
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number; // 0.0 .. 1.0
  readonly blendMode: BlendMode;
  readonly params: LayerParams;
  readonly seed: number; // Deterministic integer seed
  readonly mask: LayerMask | null;
  readonly locked?: boolean; // Optional base lock flag
}

export interface LayerStackState {
  readonly layers: readonly Layer[]; // Bottom to top: layers[0] is Background
  readonly activeLayerId: string | null;
  readonly selectedLayerIds: readonly string[];
  readonly blendSpace: BlendSpace;
}

/**
 * Creates a default Background layer for an opened image.
 */
export function createBackgroundLayer(
  id: string = 'background-layer',
  name: string = 'Background',
  locked: boolean = true
): Layer {
  return {
    id,
    type: 'image',
    name,
    visible: true,
    opacity: 1.0,
    blendMode: 'Normal',
    params: { kind: 'image' },
    seed: 0,
    mask: null,
    locked,
  };
}

/**
 * Creates an empty initial LayerStackState with a Background layer.
 */
export function createInitialStack(backgroundId?: string): LayerStackState {
  const bg = createBackgroundLayer(backgroundId);
  return {
    layers: [bg],
    activeLayerId: bg.id,
    selectedLayerIds: [bg.id],
    blendSpace: 'perceptual',
  };
}
