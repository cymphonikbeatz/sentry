/**
 * Sentry Separable Gaussian Blur & Multi-Scale Pyramid Engine (Phase 3)
 *
 * Features:
 * - Separable 2-pass Gaussian blur (horizontal + vertical).
 * - Bilinear hardware sampling trick: pairs of taps are combined into a single fetch,
 *   reducing texture lookups by ~50%.
 * - Multi-scale downsample pyramid: for large sigmas, downsamples prior to filtering
 *   so render time remains O(1) relative to radius.
 * - Kernel weights and bilinear offsets cached per sigma.
 */

import { QuadGeometry, drawFullscreenQuad } from './quad';
import { createProgram } from './shader';
import { RenderTarget } from './framebuffer';
import { RenderTargetPool } from './renderTargetPool';

const BLUR_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform vec2 u_direction; // Step vector: (1/width, 0) or (0, 1/height)
uniform int u_tapCount;
uniform float u_weights[8];
uniform float u_offsets[8];
out vec4 fragColor;

void main() {
  // Center tap
  vec4 color = texture(u_source, v_texCoord) * u_weights[0];

  // Symmetrical bilinear pairs
  for (int i = 1; i < u_tapCount; i++) {
    vec2 offset = u_direction * u_offsets[i];
    color += texture(u_source, v_texCoord + offset) * u_weights[i];
    color += texture(u_source, v_texCoord - offset) * u_weights[i];
  }

  fragColor = color;
}
`;

const DOWNSAMPLE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform vec2 u_texelSize;
out vec4 fragColor;

// 4-tap box filter with half-pixel offset for anti-aliasing
void main() {
  vec2 d = u_texelSize * 0.5;
  vec4 s = texture(u_source, v_texCoord + vec2(-d.x, -d.y)) +
           texture(u_source, v_texCoord + vec2( d.x, -d.y)) +
           texture(u_source, v_texCoord + vec2(-d.x,  d.y)) +
           texture(u_source, v_texCoord + vec2( d.x,  d.y));
  fragColor = s * 0.25;
}
`;

const UPSAMPLE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
out vec4 fragColor;

void main() {
  fragColor = texture(u_source, v_texCoord);
}
`;

export interface BilinearKernel {
  tapCount: number;
  weights: Float32Array; // Max 8
  offsets: Float32Array; // Max 8
}

/**
 * Computes bilinear-optimized 1D Gaussian kernel weights and offsets.
 * Combines tap pairs (i, i+1) into single bilinear lookups.
 */
export function computeBilinearKernel(sigma: number): BilinearKernel {
  // Clamp effective sigma to valid range
  const s = Math.max(0.1, sigma);
  const radius = Math.min(14, Math.max(1, Math.ceil(s * 2.5)));

  // Calculate discrete Gaussian weights
  const rawWeights: number[] = [];
  let sum = 0;
  for (let i = 0; i <= radius; i++) {
    const w = Math.exp(-(i * i) / (2 * s * s));
    rawWeights.push(w);
    sum += i === 0 ? w : 2 * w;
  }
  // Normalize discrete weights
  for (let i = 0; i <= radius; i++) {
    rawWeights[i] /= sum;
  }

  // Combine tap pairs via bilinear filtering:
  // offset = (i * w_i + (i+1) * w_{i+1}) / (w_i + w_{i+1})
  // weight = w_i + w_{i+1}
  const weights = new Float32Array(8);
  const offsets = new Float32Array(8);

  weights[0] = rawWeights[0];
  offsets[0] = 0.0;
  let tapCount = 1;

  for (let i = 1; i <= radius && tapCount < 8; i += 2) {
    if (i === radius) {
      // Single trailing tap
      weights[tapCount] = rawWeights[i];
      offsets[tapCount] = i;
      tapCount++;
    } else {
      const w1 = rawWeights[i];
      const w2 = rawWeights[i + 1];
      const wCombined = w1 + w2;
      const oCombined = (i * w1 + (i + 1) * w2) / wCombined;

      weights[tapCount] = wCombined;
      offsets[tapCount] = oCombined;
      tapCount++;
    }
  }

  return { tapCount, weights, offsets };
}

export class BlurRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private blurProgram: WebGLProgram | null = null;
  private downsampleProgram: WebGLProgram | null = null;
  private upsampleProgram: WebGLProgram | null = null;

  // Uniform locations
  private uDirectionLoc: WebGLUniformLocation | null = null;
  private uTapCountLoc: WebGLUniformLocation | null = null;
  private uWeightsLoc: WebGLUniformLocation | null = null;
  private uOffsetsLoc: WebGLUniformLocation | null = null;
  private uDownsampleTexelSizeLoc: WebGLUniformLocation | null = null;

  // Kernel weight cache per quantized sigma (rounded to 0.1)
  private kernelCache = new Map<number, BilinearKernel>();

  initialize(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.blurProgram) return;
    this.gl = gl;

    this.blurProgram = createProgram(gl, BLUR_VS, BLUR_FS);
    this.uDirectionLoc = gl.getUniformLocation(this.blurProgram, 'u_direction');
    this.uTapCountLoc = gl.getUniformLocation(this.blurProgram, 'u_tapCount');
    this.uWeightsLoc = gl.getUniformLocation(this.blurProgram, 'u_weights');
    this.uOffsetsLoc = gl.getUniformLocation(this.blurProgram, 'u_offsets');

    this.downsampleProgram = createProgram(gl, BLUR_VS, DOWNSAMPLE_FS);
    this.uDownsampleTexelSizeLoc = gl.getUniformLocation(this.downsampleProgram, 'u_texelSize');

    this.upsampleProgram = createProgram(gl, BLUR_VS, UPSAMPLE_FS);
  }

  getKernel(sigma: number): BilinearKernel {
    const key = Math.round(sigma * 10) / 10;
    let kernel = this.kernelCache.get(key);
    if (!kernel) {
      kernel = computeBilinearKernel(sigma);
      this.kernelCache.set(key, kernel);
    }
    return kernel;
  }

  /**
   * Executes multi-scale separable Gaussian blur on sourceTexture.
   * Returns a RenderTarget containing the blurred result at output (width, height).
   */
  blur(
    gl: WebGL2RenderingContext,
    pool: RenderTargetPool,
    quad: QuadGeometry,
    sourceTexture: WebGLTexture,
    width: number,
    height: number,
    sigma: number
  ): RenderTarget {
    if (!this.blurProgram || this.gl !== gl) {
      this.initialize(gl);
    }
    if (!this.blurProgram || !this.downsampleProgram || !this.upsampleProgram) {
      throw new Error('BlurRenderer shaders failed to initialize');
    }

    if (sigma <= 0.2) {
      // Near-zero blur: blit directly to target
      const direct = pool.acquire(width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, direct.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.upsampleProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      drawFullscreenQuad(gl, quad);
      return direct;
    }

    // Determine pyramid level based on sigma
    let pyramidLevel = 0;
    let effectiveSigma = sigma;
    let curW = width;
    let curH = height;

    if (sigma > 16.0) {
      pyramidLevel = 3;
      effectiveSigma = sigma / 8.0;
      curW = Math.max(16, Math.floor(width / 8));
      curH = Math.max(16, Math.floor(height / 8));
    } else if (sigma > 8.0) {
      pyramidLevel = 2;
      effectiveSigma = sigma / 4.0;
      curW = Math.max(16, Math.floor(width / 4));
      curH = Math.max(16, Math.floor(height / 4));
    } else if (sigma > 4.0) {
      pyramidLevel = 1;
      effectiveSigma = sigma / 2.0;
      curW = Math.max(16, Math.floor(width / 2));
      curH = Math.max(16, Math.floor(height / 2));
    }

    // Downsample phase if needed
    let downsampledTarget: RenderTarget | null = null;
    let inputTex = sourceTexture;

    if (pyramidLevel > 0) {
      downsampledTarget = pool.acquire(curW, curH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, downsampledTarget.framebuffer);
      gl.viewport(0, 0, curW, curH);
      gl.useProgram(this.downsampleProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      if (this.uDownsampleTexelSizeLoc) {
        gl.uniform2f(this.uDownsampleTexelSizeLoc, 1.0 / curW, 1.0 / curH);
      }
      drawFullscreenQuad(gl, quad);
      inputTex = downsampledTarget.texture;
    }

    // Gaussian Pass 1: Horizontal Blur (curW x curH)
    const kernel = this.getKernel(effectiveSigma);
    const pass1 = pool.acquire(curW, curH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, pass1.framebuffer);
    gl.viewport(0, 0, curW, curH);
    gl.useProgram(this.blurProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);

    gl.uniform2f(this.uDirectionLoc, 1.0 / curW, 0.0);
    gl.uniform1i(this.uTapCountLoc, kernel.tapCount);
    gl.uniform1fv(this.uWeightsLoc, kernel.weights);
    gl.uniform1fv(this.uOffsetsLoc, kernel.offsets);

    drawFullscreenQuad(gl, quad);

    // Release intermediate downsampled target
    if (downsampledTarget) {
      pool.release(downsampledTarget);
    }

    // Gaussian Pass 2: Vertical Blur (curW x curH)
    const pass2 = pool.acquire(curW, curH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pass2.framebuffer);
    gl.viewport(0, 0, curW, curH);

    gl.bindTexture(gl.TEXTURE_2D, pass1.texture);
    gl.uniform2f(this.uDirectionLoc, 0.0, 1.0 / curH);

    drawFullscreenQuad(gl, quad);
    pool.release(pass1);

    // Upsample phase back to full resolution if blurred at downsampled resolution
    if (pyramidLevel > 0) {
      const finalTarget = pool.acquire(width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, finalTarget.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.upsampleProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pass2.texture);

      drawFullscreenQuad(gl, quad);
      pool.release(pass2);
      return finalTarget;
    }

    return pass2;
  }

  dispose(): void {
    this.blurProgram = null;
    this.downsampleProgram = null;
    this.upsampleProgram = null;
    this.kernelCache.clear();
    this.gl = null;
  }
}
