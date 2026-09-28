/**
 * Sentry Layer Compositor Stub (Phase 1)
 *
 * Full multi-pass WebGL2 rendering pipeline will be implemented in Phase 2.
 */

import { ICompositor, LayerStack, CompositorFrameStats } from './types';

export class StubCompositor implements ICompositor {
  private _isInitialized = false;

  get isInitialized(): boolean {
    return this._isInitialized;
  }

  async initialize(_gl: WebGL2RenderingContext): Promise<void> {
    this._isInitialized = true;
  }

  resize(_width: number, _height: number): void {
    // Stub for Phase 2
  }

  setBaseTexture(
    _texture: WebGLTexture,
    _width: number,
    _height: number
  ): void {
    // Stub for Phase 2
  }

  render(stack: LayerStack): CompositorFrameStats {
    // Stub for Phase 2
    return {
      fps: 60,
      frameTimeMs: 16.6,
      layerCount: stack.layers.length,
    };
  }

  dispose(): void {
    this._isInitialized = false;
  }
}

export const compositor = new StubCompositor();
