/**
 * Sentry Layer Engine - Core Data Types (Phase 2)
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

export type LayerParams = ExposureParams | SolidColorParams | ImageParams;

export interface Layer {
  readonly id: string; // Stable UUID
  readonly type: 'image' | 'effect';
  readonly effectId?: 'exposure' | 'solid_color';
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number; // 0.0 .. 1.0
  readonly blendMode: BlendMode;
  readonly params: LayerParams;
  readonly seed: number; // Deterministic integer seed
  readonly mask: null; // Reserved for Phase 3+
}

export interface LayerStackState {
  readonly layers: readonly Layer[]; // Bottom to top: layers[0] is Background
  readonly activeLayerId: string | null;
  readonly blendSpace: BlendSpace;
}

/**
 * Creates a default Background layer for an opened image.
 */
export function createBackgroundLayer(id: string = 'background-layer'): Layer {
  return {
    id,
    type: 'image',
    name: 'Background',
    visible: true,
    opacity: 1.0,
    blendMode: 'Normal',
    params: { kind: 'image' },
    seed: 0,
    mask: null,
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
    blendSpace: 'perceptual',
  };
}
