/**
 * Layer Stack Data Model and Compositor Types (Phase 1 Stub)
 *
 * Full multi-pass WebGL2 compositing engine to be implemented in Phase 2.
 */

export type BlendMode =
  | 'Normal'
  | 'Multiply'
  | 'Screen'
  | 'Overlay'
  | 'Lighten'
  | 'Soft Light';

export type LayerType =
  | 'image'
  | 'effect'
  | 'adjustment'
  | 'generator'
  | 'text'
  | 'mask';

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0.0 to 1.0 (displayed as 0% - 100%)
  blendMode: BlendMode;
  type: LayerType;
  category?: string;
  effectId?: string;
  thumbnailUrl?: string;
  params: Record<string, unknown>;
  createdAt: number;
  locked?: boolean;
}

export interface LayerStack {
  layers: Layer[];
  activeLayerId: string | null;
}

export interface CompositorOptions {
  width: number;
  height: number;
  colorSpace?: 'srgb' | 'display-p3' | 'linear';
}

export interface CompositorFrameStats {
  fps: number;
  frameTimeMs: number;
  layerCount: number;
}

/**
 * Interface definition for Phase 2 Layer Compositor engine
 */
export interface ICompositor {
  readonly isInitialized: boolean;
  initialize(gl: WebGL2RenderingContext): Promise<void>;
  resize(width: number, height: number): void;
  setBaseTexture(texture: WebGLTexture, width: number, height: number): void;
  render(stack: LayerStack): CompositorFrameStats;
  dispose(): void;
}
