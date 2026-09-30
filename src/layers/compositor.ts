/**
 * Sentry Layer Compositor Engine (Phase 2)
 *
 * Implements the full multi-pass WebGL2 compositing pipeline:
 * - Source image in SRGB8_ALPHA8 (decodes to physical linear light on sample with mipmaps)
 * - All intermediate passes in RGBA16F (unclamped HDR)
 * - Ping-pong RenderTargetPool with zero per-frame allocation
 * - 6 blend modes in Perceptual (sRGB) or Linear blend space
 * - Deterministic triangular-PDF dithered final output to viewport
 * - Working resolution proxy (capped at long edge 2048)
 * - Prefix cache for sub-stack memoization
 * - Context loss and restoration safety
 * - Live dev counters for GPU resources and call tracking
 */

import { LayerStackState, Layer, LayerMask, isLiveLayer } from './types';
import { downsampleMask } from './mask';
import { RenderTargetPool } from '../gl/renderTargetPool';
import { RenderTarget, createRenderTarget } from '../gl/framebuffer';
import { QuadGeometry, createFullscreenQuad, drawFullscreenQuad } from '../gl/quad';
import { BlendRenderer } from '../gl/blend';
import { DisplayRenderer } from '../gl/displayPass';
import { BlurRenderer } from '../gl/blur';
import { createProgram } from '../gl/shader';
import { getEffect, disposeAllEffects } from '../effects/registry';
import { createTextureFromSource } from '../gl/texture';
import { fontAtlasManager } from '../effects/text/atlas';
import { textSubsystem } from '../effects/text/textSubsystem';

export interface ImageLayerTextureEntry {
  texture: WebGLTexture | null;
  width: number;
  height: number;
  blob?: Blob;
}

const PASSTHROUGH_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const PASSTHROUGH_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_image;
out vec4 fragColor;

void main() {
  vec4 color = texture(u_image, v_texCoord);
  // Phase 2 limitation note: Opaque images assumed; force alpha = 1.0
  fragColor = vec4(color.rgb, 1.0);
}
`;

const MASK_ISOLATE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_mask;
uniform bool u_inverted;
out vec4 fragColor;

void main() {
  float val = texture(u_mask, v_texCoord).r;
  if (u_inverted) val = 1.0 - val;
  fragColor = vec4(val, val, val, 1.0);
}
`;


export interface CompositorDiagnostics {
  glCallCount: number;
  activeTexturesCount: number;
  activeFboCount: number;
  lastRenderDurationMs: number;
  lastRenderDurationNs?: number;
  proxyResolution: { width: number; height: number };
  prefixCacheHit: boolean;
  renderedLayerIds: string[];
  skippedLayerIds: string[];
  timingMethod: 'EXT_disjoint_timer_query_webgl2' | 'gl.finish + 1px readPixels';
}

export class LayerCompositor {
  private gl: WebGL2RenderingContext | null = null;
  private pool: RenderTargetPool | null = null;
  private blendRenderer: BlendRenderer | null = null;
  private displayRenderer: DisplayRenderer | null = null;
  private blurRenderer: BlurRenderer = new BlurRenderer();

  // Secondary Image Layer textures
  private imageLayerTextures = new Map<string, ImageLayerTextureEntry>();


  // Shaders & Geometry
  private passthroughProgram: WebGLProgram | null = null;
  private uPassthroughImageLoc: WebGLUniformLocation | null = null;
  private maskIsolateProgram: WebGLProgram | null = null;
  private uMaskIsolateLoc: WebGLUniformLocation | null = null;
  private uMaskIsInvertedLoc: WebGLUniformLocation | null = null;
  private baseImageQuad: QuadGeometry | null = null; // flipV: true for ImageBitmap
  private fboQuad: QuadGeometry | null = null;       // flipV: false for FBO textures

  // Active Base Image
  private baseTexture: WebGLTexture | null = null;
  private baseWidth: number = 0;
  private baseHeight: number = 0;

  // Prefix Cache
  private prefixCacheTarget: RenderTarget | null = null;
  private prefixCacheFingerprint: string = '';

  // Proxy settings
  public maxProxyLongEdge: number = 2048;

  // Diagnostics
  private _glCallCount = 0;
  private _lastRenderDurationMs = 0;
  private _lastRenderDurationNs: number | undefined = undefined;
  private _lastProxyResolution = { width: 0, height: 0 };
  private _lastPrefixCacheHit = false;
  private _lastRenderedLayerIds: string[] = [];
  private _lastSkippedLayerIds: string[] = [];
  private _timingMethod: 'EXT_disjoint_timer_query_webgl2' | 'gl.finish + 1px readPixels' = 'gl.finish + 1px readPixels';
  private syncBuffer: Uint8Array = new Uint8Array(4);
  private timerExt: any = null;
  private isQueryActive = false;
  private pendingTimerQueries: { query: WebGLQuery; startTime: number }[] = [];

  get isInitialized(): boolean {
    return this.gl !== null && !this.gl.isContextLost();
  }

  get diagnostics(): CompositorDiagnostics {
    const poolStats = this.pool?.getStats();
    return {
      glCallCount: this._glCallCount,
      activeTexturesCount:
        (poolStats?.allocatedCount ?? 0) +
        (this.baseTexture ? 1 : 0) +
        this.imageLayerTextures.size +
        this.maskTextures.size,
      activeFboCount: poolStats?.allocatedCount ?? 0,
      lastRenderDurationMs: this._lastRenderDurationMs,
      lastRenderDurationNs: this._lastRenderDurationNs,
      proxyResolution: this._lastProxyResolution,
      prefixCacheHit: this._lastPrefixCacheHit,
      renderedLayerIds: [...this._lastRenderedLayerIds],
      skippedLayerIds: [...this._lastSkippedLayerIds],
      timingMethod: this._timingMethod,
    };
  }

  /**
   * Polls any pending EXT_disjoint_timer_query_webgl2 queries across animation frames.
   * If a query result is available and not disjoint, updates lastRenderDurationNs and lastRenderDurationMs.
   */
  public pollPendingQueries(): void {
    if (!this.gl || !this.timerExt || this.pendingTimerQueries.length === 0) return;
    const gl = this.gl;
    const timerExt = this.timerExt;

    for (let i = this.pendingTimerQueries.length - 1; i >= 0; i--) {
      const item = this.pendingTimerQueries[i];
      const available = gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);

      if (disjoint) {
        gl.deleteQuery(item.query);
        this.pendingTimerQueries.splice(i, 1);
        continue;
      }

      if (available) {
        const elapsedNs = gl.getQueryParameter(item.query, gl.QUERY_RESULT);
        this._lastRenderDurationNs = elapsedNs;
        this._lastRenderDurationMs = parseFloat((elapsedNs / 1_000_000).toFixed(3));
        gl.deleteQuery(item.query);
        this.pendingTimerQueries.splice(i, 1);
      }
    }
  }

  /**
   * Initializes or re-initializes all WebGL2 resources.
   */
  initialize(gl: WebGL2RenderingContext): void {
    this.dispose(false);

    this.gl = gl;
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this._timingMethod = this.timerExt ? 'EXT_disjoint_timer_query_webgl2' : 'gl.finish + 1px readPixels';
    this.pool = new RenderTargetPool(gl);
    this.blendRenderer = new BlendRenderer(gl);
    this.displayRenderer = new DisplayRenderer(gl);
    this.blurRenderer.initialize(gl);

    this.passthroughProgram = createProgram(gl, PASSTHROUGH_VS, PASSTHROUGH_FS);
    this.uPassthroughImageLoc = gl.getUniformLocation(this.passthroughProgram, 'u_image');

    this.maskIsolateProgram = createProgram(gl, PASSTHROUGH_VS, MASK_ISOLATE_FS);
    this.uMaskIsolateLoc = gl.getUniformLocation(this.maskIsolateProgram, 'u_mask');
    this.uMaskIsInvertedLoc = gl.getUniformLocation(this.maskIsolateProgram, 'u_inverted');

    // Quad with vertical flip for ImageBitmap sources
    this.baseImageQuad = createFullscreenQuad(gl, true);
    // Quad for FBO-to-FBO and final display
    this.fboQuad = createFullscreenQuad(gl, false);

    this._glCallCount = 0;
  }

  setImageLayerTexture(
    layerId: string,
    texture: WebGLTexture,
    width: number,
    height: number,
    blob?: Blob
  ): void {
    const existing = this.imageLayerTextures.get(layerId);
    if (existing && this.gl && existing.texture !== texture) {
      this.gl.deleteTexture(existing.texture);
    }
    this.imageLayerTextures.set(layerId, { texture, width, height, blob });
    this.invalidatePrefixCache();
  }

  removeImageLayerTexture(layerId: string): void {
    const existing = this.imageLayerTextures.get(layerId);
    if (existing && this.gl) {
      this.gl.deleteTexture(existing.texture);
    }
    this.imageLayerTextures.delete(layerId);
    this.invalidatePrefixCache();
  }

  getImageLayerEntry(layerId: string): ImageLayerTextureEntry | undefined {
    return this.imageLayerTextures.get(layerId);
  }

  getAllImageLayerEntries(): [string, ImageLayerTextureEntry][] {
    return Array.from(this.imageLayerTextures.entries());
  }

  disposeAllImageLayerTextures(): void {
    if (this.gl) {
      for (const entry of this.imageLayerTextures.values()) {
        if (entry.texture) {
          try { this.gl.deleteTexture(entry.texture); } catch {}
        }
      }
    }
    this.imageLayerTextures.clear();
  }

  private maskTextures: Map<
    string,
    { texture: WebGLTexture; width: number; height: number; dataRef: Uint8Array }
  > = new Map();

  getOrCreateMaskTexture(
    gl: WebGL2RenderingContext,
    mask: LayerMask,
    targetWidth: number,
    targetHeight: number
  ): WebGLTexture {
    const existing = this.maskTextures.get(mask.id);
    if (
      existing &&
      existing.width === targetWidth &&
      existing.height === targetHeight &&
      existing.dataRef === mask.data
    ) {
      return existing.texture;
    }

    if (existing) {
      try { gl.deleteTexture(existing.texture); } catch {}
      this.maskTextures.delete(mask.id);
    }

    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL mask texture');

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Single-channel R8 unpack alignment and Y-orientation (row 0 at top matches NDC +1.0)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    if (mask.width === targetWidth && mask.height === targetHeight) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        targetWidth,
        targetHeight,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        mask.data
      );
    } else {
      // Scale between export resolution and interactive proxy
      const downsampled = downsampleMask(mask, targetWidth, targetHeight);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        targetWidth,
        targetHeight,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        downsampled
      );
    }

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    this.maskTextures.set(mask.id, {
      texture: tex,
      width: targetWidth,
      height: targetHeight,
      dataRef: mask.data,
    });

    return tex;
  }

  removeMaskTexture(maskId: string): void {
    const existing = this.maskTextures.get(maskId);
    if (existing && this.gl) {
      try { this.gl.deleteTexture(existing.texture); } catch {}
    }
    this.maskTextures.delete(maskId);
    this.invalidatePrefixCache();
  }

  disposeAllMaskTextures(): void {
    if (this.gl) {
      for (const entry of this.maskTextures.values()) {
        try { this.gl.deleteTexture(entry.texture); } catch {}
      }
    }
    this.maskTextures.clear();
  }


  handleContextLost(): void {
    this.invalidatePrefixCache();
    if (this.pool) {
      this.pool.dispose();
      this.pool = null;
    }
    if (this.blendRenderer) {
      this.blendRenderer.dispose();
      this.blendRenderer = null;
    }
    if (this.displayRenderer) {
      this.displayRenderer.dispose();
      this.displayRenderer = null;
    }
    this.blurRenderer.dispose();
    fontAtlasManager.dispose();
    textSubsystem.dispose();
    disposeAllEffects();
    if (this.passthroughProgram && this.gl) {
      try { this.gl.deleteProgram(this.passthroughProgram); } catch {}
      this.passthroughProgram = null;
    }
    if (this.maskIsolateProgram && this.gl) {
      try { this.gl.deleteProgram(this.maskIsolateProgram); } catch {}
      this.maskIsolateProgram = null;
    }
    if (this.baseImageQuad) {
      this.baseImageQuad.destroy();
      this.baseImageQuad = null;
    }
    if (this.fboQuad) {
      this.fboQuad.destroy();
      this.fboQuad = null;
    }
    for (const entry of this.imageLayerTextures.values()) {
      entry.texture = null;
    }
    this.disposeAllMaskTextures();
    this.baseTexture = null;
    this.gl = null;
  }

  async restoreImageLayerTextures(gl: WebGL2RenderingContext): Promise<void> {
    for (const entry of this.imageLayerTextures.values()) {
      if (entry.blob) {
        const bitmap = await createImageBitmap(entry.blob, {
          imageOrientation: 'from-image',
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        const tex = createTextureFromSource(gl, bitmap, {
          internalFormat: gl.SRGB8_ALPHA8,
          generateMipmaps: true,
          filter: 'linear',
        });
        entry.texture = tex.texture;
        entry.width = bitmap.width;
        entry.height = bitmap.height;
        bitmap.close();
      }
    }
  }

  get baseDimensions(): { width: number; height: number } {
    return { width: this.baseWidth || 1920, height: this.baseHeight || 1080 };
  }

  /**
   * Sets the base image texture (SRGB8_ALPHA8) and dimensions.
   */
  setBaseTexture(texture: WebGLTexture, width: number, height: number): void {
    this.baseTexture = texture;
    this.baseWidth = width;
    this.baseHeight = height;
    this.invalidatePrefixCache();
  }

  /**
   * Computes the working proxy resolution (long edge capped at maxProxyLongEdge).
   */
  getProxyResolution(originalWidth: number, originalHeight: number): { width: number; height: number } {
    const longEdge = Math.max(originalWidth, originalHeight);
    if (longEdge <= this.maxProxyLongEdge || longEdge === 0) {
      return { width: Math.max(1, originalWidth), height: Math.max(1, originalHeight) };
    }
    const scale = this.maxProxyLongEdge / longEdge;
    return {
      width: Math.max(1, Math.round(originalWidth * scale)),
      height: Math.max(1, Math.round(originalHeight * scale)),
    };
  }

  /**
   * Invalidates the prefix accumulation cache.
   */
  invalidatePrefixCache(): void {
    if (this.prefixCacheTarget) {
      this.prefixCacheTarget.destroy();
      this.prefixCacheTarget = null;
    }
    this.prefixCacheFingerprint = '';
  }

  private computeFingerprint(
    layers: readonly Layer[],
    upToIndex: number,
    blendSpace: string,
    w: number,
    h: number
  ): string {
    let s = `${blendSpace}:${w}x${h}`;
    for (let i = 0; i <= upToIndex; i++) {
      const l = layers[i];
      const maskKey = l.mask ? `${l.mask.id}:${l.mask.enabled}:${l.mask.inverted}` : 'none';
      s += `|${l.id}:${l.visible}:${l.opacity}:${l.blendMode}:${JSON.stringify(l.params)}:${maskKey}`;
    }
    return s;
  }

  /**
   * Copies texture into destination framebuffer using passthrough shader.
   */
  private copyTexture(
    sourceTexture: WebGLTexture,
    destFbo: WebGLFramebuffer,
    width: number,
    height: number,
    quad: QuadGeometry
  ): void {
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.passthroughProgram!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uPassthroughImageLoc !== null) {
      gl.uniform1i(this.uPassthroughImageLoc, 0);
    }
    drawFullscreenQuad(gl, quad);
    this._glCallCount += 4;
  }

  /**
   * Releases an acquired RenderTarget back to the pool.
   */
  releaseTarget(target: RenderTarget | null): void {
    if (this.pool && target) {
      this.pool.release(target);
    }
  }

  /**
   * Renders the layer stack into an RGBA16F intermediate target of specified dimensions.
   * Can be used for interactive proxy rendering or full-resolution export (Phase 9).
   */
  renderToTarget(
    stack: LayerStackState,
    targetWidth: number,
    targetHeight: number
  ): RenderTarget | null {
    const gl = this.gl;
    const pool = this.pool;
    const blendRenderer = this.blendRenderer;
    const fboQuad = this.fboQuad;
    const baseImageQuad = this.baseImageQuad;
    const passthroughProgram = this.passthroughProgram;

    if (
      !gl ||
      !pool ||
      !blendRenderer ||
      !fboQuad ||
      !baseImageQuad ||
      !passthroughProgram ||
      gl.isContextLost()
    ) {
      return null;
    }

    const layers = stack.layers;
    if (layers.length === 0) {
      return null;
    }

    // Garbage-collect any mask textures whose masks are no longer in the stack
    const activeMaskIds = new Set<string>();
    for (const l of layers) {
      if (l.mask?.id) activeMaskIds.add(l.mask.id);
    }
    for (const [maskId, entry] of this.maskTextures.entries()) {
      if (!activeMaskIds.has(maskId)) {
        try { gl.deleteTexture(entry.texture); } catch {}
        this.maskTextures.delete(maskId);
      }
    }

    let accumulation!: RenderTarget;

    const isolatedLayer = layers.find((l) => l.mask?.isolated && l.mask.enabled);
    if (isolatedLayer?.mask && this.maskIsolateProgram) {
      accumulation = pool.acquire(targetWidth, targetHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, accumulation.framebuffer);
      gl.viewport(0, 0, targetWidth, targetHeight);
      let maskTex = this.getOrCreateMaskTexture(gl, isolatedLayer.mask, targetWidth, targetHeight);
      let blurredMaskTarget: RenderTarget | null = null;
      if (isolatedLayer.mask.feather && isolatedLayer.mask.feather > 0) {
        blurredMaskTarget = this.blurRenderer.blur(
          gl,
          pool,
          fboQuad,
          maskTex,
          targetWidth,
          targetHeight,
          isolatedLayer.mask.feather
        );
        maskTex = blurredMaskTarget.texture;
      }
      gl.useProgram(this.maskIsolateProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      if (this.uMaskIsolateLoc !== null) gl.uniform1i(this.uMaskIsolateLoc, 0);
      if (this.uMaskIsInvertedLoc !== null) gl.uniform1i(this.uMaskIsInvertedLoc, isolatedLayer.mask.inverted ? 1 : 0);
      drawFullscreenQuad(gl, fboQuad);
      if (blurredMaskTarget) {
        pool.release(blurredMaskTarget);
      }
      this._glCallCount += 5;
      this._lastRenderedLayerIds = [isolatedLayer.id];
      this._lastSkippedLayerIds = layers.filter((l) => l.id !== isolatedLayer.id).map((l) => l.id);
      return accumulation;
    }

    const longEdge = Math.max(targetWidth, targetHeight);
    const activeLayerIndex = layers.findIndex((l) => l.id === stack.activeLayerId);
    let startIndex = 1;

    // Check if we can leverage the prefix cache for layers below the active layer
    let prefixIndex = activeLayerIndex > 1 ? activeLayerIndex - 1 : -1;
    // Cannot cache at or above any visible live animated layer
    const firstLiveIndex = layers.findIndex((l) => isLiveLayer(l));
    if (firstLiveIndex !== -1 && prefixIndex >= firstLiveIndex) {
      prefixIndex = firstLiveIndex - 1;
    }
    let cacheHit = false;

    if (prefixIndex >= 1) {
      const currentFingerprint = this.computeFingerprint(
        layers,
        prefixIndex,
        stack.blendSpace,
        targetWidth,
        targetHeight
      );

      if (
        this.prefixCacheTarget &&
        this.prefixCacheTarget.width === targetWidth &&
        this.prefixCacheTarget.height === targetHeight &&
        this.prefixCacheFingerprint === currentFingerprint
      ) {
        // Cache hit! Copy cached prefix accumulation into working target
        accumulation = pool.acquire(targetWidth, targetHeight);
        this.copyTexture(this.prefixCacheTarget.texture, accumulation.framebuffer, targetWidth, targetHeight, fboQuad);
        startIndex = prefixIndex + 1;
        cacheHit = true;
      }
    }

    this._lastPrefixCacheHit = cacheHit;

    const renderedLayerIds: string[] = [];
    const skippedLayerIds: string[] = [];

    if (cacheHit) {
      for (let k = 0; k <= prefixIndex; k++) {
        skippedLayerIds.push(layers[k].id);
      }
    } else {
      renderedLayerIds.push(layers[0].id);
    }

    if (!cacheHit) {
      accumulation = pool.acquire(targetWidth, targetHeight);

      // Layer 0: Background image
      const bgLayer = layers[0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, accumulation.framebuffer);
      gl.viewport(0, 0, targetWidth, targetHeight);
      this._glCallCount++;

      if (bgLayer.visible && this.baseTexture) {
        gl.useProgram(passthroughProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.baseTexture);
        if (this.uPassthroughImageLoc !== null) {
          gl.uniform1i(this.uPassthroughImageLoc, 0);
        }
        drawFullscreenQuad(gl, baseImageQuad);
        this._glCallCount += 3;
      } else {
        gl.clearColor(0.0, 0.0, 0.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this._glCallCount += 2;
      }
    }

    // Process effect layers bottom to top
    for (let i = startIndex; i < layers.length; i++) {
      const layer = layers[i];

      if (layer.visible && layer.opacity > 0.0 && layer.effectId) {
        renderedLayerIds.push(layer.id);
        const effectDef = getEffect(layer.effectId);
        if (effectDef) {
          // 1. Run effect pass: reads current accumulation, writes to effectTarget
          const effectTarget = pool.acquire(targetWidth, targetHeight);
          effectDef.render(
            {
              gl,
              quad: fboQuad,
              sourceTexture: accumulation.texture,
              targetFramebuffer: effectTarget.framebuffer,
              width: targetWidth,
              height: targetHeight,
              longEdge,
              seed: layer.seed,
              pool,
              blurRenderer: this.blurRenderer,
              layerTexture: (() => {
                const entry = this.imageLayerTextures.get(layer.id);
                return entry && entry.texture ? { texture: entry.texture, width: entry.width, height: entry.height } : null;
              })(),
              time: performance.now() / 1000.0,
            },
            layer.params
          );
          this._glCallCount += 4;

          // 2. Blend pass: blends accumulation and effectTarget into nextAccumulation
          let maskTex: WebGLTexture | null = null;
          let maskInverted = false;
          let maskDensity = 1.0;
          let blurredMaskTarget: RenderTarget | null = null;
          if (layer.mask && layer.mask.enabled) {
            maskTex = this.getOrCreateMaskTexture(gl, layer.mask, targetWidth, targetHeight);
            maskInverted = layer.mask.inverted;
            maskDensity = layer.mask.density ?? 1.0;
            if (layer.mask.feather && layer.mask.feather > 0) {
              blurredMaskTarget = this.blurRenderer.blur(
                gl,
                pool,
                fboQuad,
                maskTex,
                targetWidth,
                targetHeight,
                layer.mask.feather
              );
              maskTex = blurredMaskTarget.texture;
            }
          }

          const nextAccumulation = pool.acquire(targetWidth, targetHeight);
          blendRenderer.blend(
            accumulation.texture,
            effectTarget.texture,
            nextAccumulation.framebuffer,
            fboQuad,
            targetWidth,
            targetHeight,
            layer.opacity,
            layer.blendMode,
            stack.blendSpace,
            maskTex,
            maskInverted,
            maskDensity
          );
          this._glCallCount += 6;

          if (blurredMaskTarget) {
            pool.release(blurredMaskTarget);
          }

          // Release intermediate effect target and previous accumulation
          pool.release(effectTarget);
          pool.release(accumulation);
          accumulation = nextAccumulation;
        }
      } else {
        skippedLayerIds.push(layer.id);
      }

      // If we just finished layer prefixIndex on a cache miss, update the prefix cache
      if (!cacheHit && i === prefixIndex && prefixIndex >= 1) {
        if (!this.prefixCacheTarget || this.prefixCacheTarget.width !== targetWidth || this.prefixCacheTarget.height !== targetHeight) {
          if (this.prefixCacheTarget) this.prefixCacheTarget.destroy();
          this.prefixCacheTarget = createRenderTarget(gl, targetWidth, targetHeight, {
            internalFormat: gl.RGBA16F,
            format: gl.RGBA,
            type: gl.HALF_FLOAT,
            minFilter: gl.LINEAR,
            magFilter: gl.LINEAR,
          });
        }
        this.copyTexture(accumulation.texture, this.prefixCacheTarget.framebuffer, targetWidth, targetHeight, fboQuad);
        this.prefixCacheFingerprint = this.computeFingerprint(layers, prefixIndex, stack.blendSpace, targetWidth, targetHeight);
      }
    }

    this._lastRenderedLayerIds = renderedLayerIds;
    this._lastSkippedLayerIds = skippedLayerIds;

    return accumulation;
  }

  /**
   * Performs an asynchronous render using EXT_disjoint_timer_query_webgl2.
   * Begins query before render, ends query after, then polls across subsequent
   * animation frames until QUERY_RESULT_AVAILABLE is true, reading elapsed nanoseconds.
   */
  async renderWithTimerQuery(
    stack: LayerStackState,
    canvasWidth: number,
    canvasHeight: number,
    zoom: number = 1.0,
    panOffset: { x: number; y: number } = { x: 0, y: 0 }
  ): Promise<{
    elapsedNs: number;
    durationMs: number;
    disjoint: boolean;
    width: number;
    height: number;
    prefixCacheHit: boolean;
    renderedLayerIds: string[];
    skippedLayerIds: string[];
  }> {
    const gl = this.gl;
    const pool = this.pool;
    const displayRenderer = this.displayRenderer;
    const fboQuad = this.fboQuad;
    const timerExt = this.timerExt;

    if (!gl || !pool || !displayRenderer || !fboQuad || gl.isContextLost() || !timerExt) {
      throw new Error('Timer query extension or GL resources unavailable');
    }

    const origW = this.baseWidth || canvasWidth;
    const origH = this.baseHeight || canvasHeight;
    const proxy = this.getProxyResolution(origW, origH);
    this._lastProxyResolution = proxy;
    this._timingMethod = 'EXT_disjoint_timer_query_webgl2';

    if (this.isQueryActive) {
      try {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      } catch {}
      this.isQueryActive = false;
    }

    const query = gl.createQuery();
    if (!query) throw new Error('Failed to create WebGLQuery');

    this.isQueryActive = true;
    gl.beginQuery(timerExt.TIME_ELAPSED_EXT, query);

    const resultTarget = this.renderToTarget(stack, proxy.width, proxy.height);
    if (resultTarget) {
      displayRenderer.render(
        resultTarget.texture,
        fboQuad,
        canvasWidth,
        canvasHeight,
        proxy.width,
        proxy.height,
        null,
        zoom,
        panOffset
      );
      this._glCallCount += 4;
      pool.release(resultTarget);
    }

    gl.endQuery(timerExt.TIME_ELAPSED_EXT);
    this.isQueryActive = false;
    gl.flush();

    // Poll across subsequent animation frames until gl.QUERY_RESULT_AVAILABLE is true
    const result = await new Promise<{ elapsedNs: number; disjoint: boolean }>((resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 200;

      const check = () => {
        if (!this.gl || this.gl.isContextLost()) {
          reject(new Error('GL context lost while polling timer query'));
          return;
        }

        const available = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
        const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);

        if (disjoint) {
          gl.deleteQuery(query);
          resolve({ elapsedNs: 0, disjoint: true });
          return;
        }

        if (available) {
          const elapsedNs = gl.getQueryParameter(query, gl.QUERY_RESULT);
          gl.deleteQuery(query);
          resolve({ elapsedNs, disjoint: false });
        } else {
          attempts++;
          if (attempts > maxAttempts) {
            gl.deleteQuery(query);
            reject(new Error('Timer query timed out after 200 checks'));
            return;
          }
          setTimeout(check, 10);
        }
      };

      setTimeout(check, 10);
    });

    const durationMs = result.elapsedNs / 1_000_000;
    this._lastRenderDurationNs = result.elapsedNs;
    this._lastRenderDurationMs = parseFloat(durationMs.toFixed(3));

    return {
      elapsedNs: result.elapsedNs,
      durationMs,
      disjoint: result.disjoint,
      width: proxy.width,
      height: proxy.height,
      prefixCacheHit: this._lastPrefixCacheHit,
      renderedLayerIds: [...this._lastRenderedLayerIds],
      skippedLayerIds: [...this._lastSkippedLayerIds],
    };
  }

  /**
   * Explicitly runs a render with gl.finish() + 1px readPixels CPU synchronization.
   * Returns measured milliseconds.
   */
  renderWithSync(
    stack: LayerStackState,
    canvasWidth: number,
    canvasHeight: number,
    zoom: number = 1.0,
    panOffset: { x: number; y: number } = { x: 0, y: 0 }
  ): {
    durationMs: number;
    width: number;
    height: number;
    prefixCacheHit: boolean;
    renderedLayerIds: string[];
    skippedLayerIds: string[];
  } {
    const gl = this.gl;
    const pool = this.pool;
    const displayRenderer = this.displayRenderer;
    const fboQuad = this.fboQuad;

    if (!gl || !pool || !displayRenderer || !fboQuad || gl.isContextLost()) {
      return {
        durationMs: 0,
        width: 0,
        height: 0,
        prefixCacheHit: false,
        renderedLayerIds: [],
        skippedLayerIds: [],
      };
    }

    const origW = this.baseWidth || canvasWidth;
    const origH = this.baseHeight || canvasHeight;
    const proxy = this.getProxyResolution(origW, origH);
    this._lastProxyResolution = proxy;
    this._timingMethod = 'gl.finish + 1px readPixels';

    gl.finish();
    const tStart = performance.now();

    const resultTarget = this.renderToTarget(stack, proxy.width, proxy.height);
    if (resultTarget) {
      displayRenderer.render(
        resultTarget.texture,
        fboQuad,
        canvasWidth,
        canvasHeight,
        proxy.width,
        proxy.height,
        null,
        zoom,
        panOffset
      );
      this._glCallCount += 4;
      pool.release(resultTarget);
    }

    gl.finish();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.syncBuffer);

    const tEnd = performance.now();
    const duration = parseFloat((tEnd - tStart).toFixed(2));
    this._lastRenderDurationMs = duration;

    return {
      durationMs: duration,
      width: proxy.width,
      height: proxy.height,
      prefixCacheHit: this._lastPrefixCacheHit,
      renderedLayerIds: [...this._lastRenderedLayerIds],
      skippedLayerIds: [...this._lastSkippedLayerIds],
    };
  }

  /**
   * Main interactive render pass:
   * 1. Resolves proxy resolution
   * 2. Renders stack through effect passes and blend modes in linear RGBA16F
   * 3. Executes final sRGB dithered aspect-fit pass to the viewport
   */
  render(
    stack: LayerStackState,
    canvasWidth: number,
    canvasHeight: number,
    zoom: number = 1.0,
    panOffset: { x: number; y: number } = { x: 0, y: 0 }
  ): { renderTimeMs: number; width: number; height: number } {
    const gl = this.gl;
    const pool = this.pool;
    const displayRenderer = this.displayRenderer;
    const fboQuad = this.fboQuad;

    if (!gl || !pool || !displayRenderer || !fboQuad || gl.isContextLost()) {
      return { renderTimeMs: 0, width: 0, height: 0 };
    }

    const origW = this.baseWidth || canvasWidth;
    const origH = this.baseHeight || canvasHeight;
    const proxy = this.getProxyResolution(origW, origH);
    this._lastProxyResolution = proxy;

    const timerExt = this.timerExt;
    let activeQuery: WebGLQuery | null = null;
    let tStart = 0;

    if (timerExt && !this.isQueryActive) {
      this._timingMethod = 'EXT_disjoint_timer_query_webgl2';
      activeQuery = gl.createQuery();
      if (activeQuery) {
        this.isQueryActive = true;
        gl.beginQuery(timerExt.TIME_ELAPSED_EXT, activeQuery);
      }
    } else {
      this._timingMethod = 'gl.finish + 1px readPixels';
      gl.finish();
      tStart = performance.now();
    }

    // Render stack to intermediate RGBA16F accumulation target
    const resultTarget = this.renderToTarget(stack, proxy.width, proxy.height);

    if (resultTarget) {
      // Final pass: linear to sRGB encode + deterministic triangular-PDF dither + aspect-fit
      displayRenderer.render(
        resultTarget.texture,
        fboQuad,
        canvasWidth,
        canvasHeight,
        proxy.width,
        proxy.height,
        null,
        zoom,
        panOffset
      );
      this._glCallCount += 4;

      // Return accumulation target to pool
      pool.release(resultTarget);
    }

    if (timerExt && activeQuery) {
      gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      this.isQueryActive = false;
      this.pendingTimerQueries.push({ query: activeQuery, startTime: performance.now() });
      this.pollPendingQueries();
    } else if (tStart > 0) {
      // Force GPU pipeline execution to complete
      gl.finish();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.syncBuffer);

      const tEnd = performance.now();
      const duration = parseFloat((tEnd - tStart).toFixed(2));
      this._lastRenderDurationMs = duration;
    }

    return {
      renderTimeMs: this._lastRenderDurationMs,
      width: proxy.width,
      height: proxy.height,
    };
  }

  /**
   * Explicitly cleans up all GPU resources.
   */
  dispose(clearTextures: boolean = true): void {
    this.invalidatePrefixCache();
    if (this.gl && this.pendingTimerQueries.length > 0) {
      for (const item of this.pendingTimerQueries) {
        this.gl.deleteQuery(item.query);
      }
      this.pendingTimerQueries = [];
    }
    if (this.pool) {
      this.pool.dispose();
      this.pool = null;
    }
    if (this.blendRenderer) {
      this.blendRenderer.dispose();
      this.blendRenderer = null;
    }
    if (this.displayRenderer) {
      this.displayRenderer.dispose();
      this.displayRenderer = null;
    }
    this.blurRenderer.dispose();
    disposeAllEffects();
    if (clearTextures) {
      this.disposeAllImageLayerTextures();
    } else {
      for (const entry of this.imageLayerTextures.values()) {
        entry.texture = null;
      }
    }
    if (this.passthroughProgram && this.gl) {
      this.gl.deleteProgram(this.passthroughProgram);
      this.passthroughProgram = null;
    }
    if (this.maskIsolateProgram && this.gl) {
      this.gl.deleteProgram(this.maskIsolateProgram);
      this.maskIsolateProgram = null;
    }
    if (this.baseImageQuad) {
      this.baseImageQuad.destroy();
      this.baseImageQuad = null;
    }
    if (this.fboQuad) {
      this.fboQuad.destroy();
      this.fboQuad = null;
    }
    this.gl = null;
    this.baseTexture = null;
    this._glCallCount = 0;
  }
}

export const compositor = new LayerCompositor();
