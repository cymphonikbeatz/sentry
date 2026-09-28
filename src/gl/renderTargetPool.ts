/**
 * Render Target Pool for WebGL2
 *
 * Allocates, pools, and reuses RGBA16F intermediate render targets by dimension.
 * Prevents per-frame allocation and leaks, providing explicit disposal.
 */

import { RenderTarget, createRenderTarget } from './framebuffer';

export interface PoolStats {
  allocatedCount: number;
  availableCount: number;
  inUseCount: number;
}

export class RenderTargetPool {
  private gl: WebGL2RenderingContext;
  private available: RenderTarget[] = [];
  private inUse: Set<RenderTarget> = new Set();
  private totalAllocated = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /**
   * Acquires an RGBA16F RenderTarget matching the specified width and height.
   * If a pooled target is available, reuses it; otherwise allocates a new one.
   */
  acquire(width: number, height: number): RenderTarget {
    const gl = this.gl;
    const matchIndex = this.available.findIndex(
      (t) => t.width === width && t.height === height
    );

    let target: RenderTarget;

    if (matchIndex !== -1) {
      target = this.available.splice(matchIndex, 1)[0];
    } else {
      // Allocate RGBA16F intermediate target with linear filtering
      target = createRenderTarget(gl, width, height, {
        internalFormat: gl.RGBA16F,
        format: gl.RGBA,
        type: gl.HALF_FLOAT,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
      });
      this.totalAllocated++;
    }

    this.inUse.add(target);
    return target;
  }

  /**
   * Releases an acquired RenderTarget back to the pool for reuse.
   */
  release(target: RenderTarget): void {
    if (this.inUse.has(target)) {
      this.inUse.delete(target);
      this.available.push(target);
    }
  }

  /**
   * Releases multiple render targets.
   */
  releaseAll(targets: RenderTarget[]): void {
    for (const t of targets) {
      this.release(t);
    }
  }

  /**
   * Gets pool allocation diagnostics.
   */
  getStats(): PoolStats {
    return {
      allocatedCount: this.totalAllocated,
      availableCount: this.available.length,
      inUseCount: this.inUse.size,
    };
  }

  /**
   * Destroys all pooled GPU resources.
   */
  dispose(): void {
    for (const target of this.available) {
      target.destroy();
    }
    for (const target of this.inUse) {
      target.destroy();
    }
    this.available = [];
    this.inUse.clear();
    this.totalAllocated = 0;
  }
}
