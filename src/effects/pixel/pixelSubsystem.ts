/**
 * Sentry Pixel Subsystem Renderer (Phase 6)
 *
 * Core engine providing:
 * 1. Shared Quantize GLSL Library (perceptual luminance, posterization, Bayer sampling, ramps)
 * 2. Shared Cell-Based Compute Pass (reusable NxN downsampling for Halftone, Dots, Pixelate, Stippling, Pointillism)
 * 3. Specialized high-performance shader passes for all 9 PIXEL effects
 */

import { EffectRenderContext } from '../registry';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { RenderTarget } from '../../gl/renderTargetPool';
import { hexToLinearRgb } from '../../gl/color';
import { bayerTextureManager } from './bayerTexture';
import { computeGridDimensions } from '../text/math';

// ============================================================================
// 1. Shared Quantize GLSL Library
// ============================================================================

export const QUANTIZE_GLSL = `
// Fast Rec.709 Linear Luminance
float getLinearLum(vec3 c) {
  return clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
}

// Exact Piecewise sRGB Perceptual Luminance (percLum)
float getPercLum(vec3 c) {
  float lum = getLinearLum(c);
  return (lum <= 0.0031308)
    ? (lum * 12.92)
    : (1.055 * pow(max(0.0, lum), 1.0 / 2.4) - 0.055);
}

// Scalar Posterization into N discrete levels
float posterizeScalar(float val, float levels) {
  if (levels <= 1.0) return 0.0;
  return floor(clamp(val, 0.0, 1.0) * (levels - 1.0) + 0.5) / (levels - 1.0);
}

// RGB Channel-wise Posterization
vec3 posterizeRgb(vec3 rgb, float levels) {
  if (levels <= 1.0) return vec3(0.0);
  return floor(clamp(rgb, 0.0, 1.0) * (levels - 1.0) + 0.5) / (levels - 1.0);
}

// Deterministic 2D Hash (0..1)
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  float n = sin(dot(p, vec2(12.9898, 78.233)));
  return fract(vec2(262144.0, 32768.0) * n);
}

// Thermal Camera Color Ramp
vec3 thermalRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.2) {
    return mix(vec3(0.0, 0.0, 0.5), vec3(0.0, 0.6, 1.0), t / 0.2);
  } else if (t < 0.4) {
    return mix(vec3(0.0, 0.6, 1.0), vec3(0.0, 0.85, 0.2), (t - 0.2) / 0.2);
  } else if (t < 0.7) {
    return mix(vec3(0.0, 0.85, 0.2), vec3(1.0, 0.85, 0.0), (t - 0.4) / 0.3);
  } else if (t < 0.9) {
    return mix(vec3(1.0, 0.85, 0.0), vec3(0.9, 0.1, 0.0), (t - 0.7) / 0.2);
  } else {
    return mix(vec3(0.9, 0.1, 0.0), vec3(1.0, 1.0, 1.0), (t - 0.9) / 0.1);
  }
}

// Iron / Inferno Ramp
vec3 ironRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  return vec3(
    clamp(sin(t * 3.14159 * 0.7) * 1.2, 0.0, 1.0),
    clamp(pow(t, 2.0) * 0.9, 0.0, 1.0),
    clamp(pow(t, 4.0) * 0.8 + (1.0 - t) * 0.15 * step(t, 0.2), 0.0, 1.0)
  );
}

// Rainbow Spectrum Ramp
vec3 rainbowRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  return clamp(vec3(
    abs(t * 6.0 - 3.0) - 1.0,
    2.0 - abs(t * 6.0 - 2.0),
    2.0 - abs(t * 6.0 - 4.0)
  ), 0.0, 1.0);
}
`;

// ============================================================================
// 2. Shared Cell Sampler Compute Pass
// ============================================================================

const CELL_COMPUTE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const CELL_COMPUTE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform vec2 u_cellSize;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec2 cellIndex = floor(gl_FragCoord.xy);
  if (cellIndex.x >= u_gridSize.x || cellIndex.y >= u_gridSize.y) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 cellStartUV = (cellIndex * u_cellSize) / u_imageSize;
  vec2 cellNormSize = u_cellSize / u_imageSize;

  vec3 avgColor = vec3(0.0);
  // 3x3 uniform grid of samples per cell
  for (int y = 0; y < 3; y++) {
    for (int x = 0; x < 3; x++) {
      vec2 offset = vec2(float(x) + 0.5, float(y) + 0.5) / 3.0;
      vec2 sampleUV = cellStartUV + offset * cellNormSize;
      avgColor += texture(u_source, sampleUV).rgb;
    }
  }
  avgColor /= 9.0;

  float percLum = getPercLum(avgColor);
  // RGBA: RGB = average linear color, A = perceptual luminance [0..1]
  fragColor = vec4(avgColor, percLum);
}
`;

// ============================================================================
// 3. Pixel Subsystem Renderer Class
// ============================================================================

export class PixelSubsystemRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private cellComputeProgram: WebGLProgram | null = null;

  // Compute Uniforms
  private uCompImageSizeLoc: WebGLUniformLocation | null = null;
  private uCompGridSizeLoc: WebGLUniformLocation | null = null;
  private uCompCellSizeLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.cellComputeProgram) return;
    this.dispose();
    this.gl = gl;

    this.cellComputeProgram = createProgram(gl, CELL_COMPUTE_VS, CELL_COMPUTE_FS);
    this.uCompImageSizeLoc = gl.getUniformLocation(this.cellComputeProgram, 'u_imageSize');
    this.uCompGridSizeLoc = gl.getUniformLocation(this.cellComputeProgram, 'u_gridSize');
    this.uCompCellSizeLoc = gl.getUniformLocation(this.cellComputeProgram, 'u_cellSize');
  }

  /**
   * Computes downsampled cell average color and luminance into a RenderTarget.
   * Shared by Halftone, Dots, Pixelate, Stippling, and Pointillism.
   */
  computeCells(
    context: EffectRenderContext,
    cellSizeNormalized: number
  ): { target: RenderTarget; gridX: number; gridY: number; cellPixels: number } {
    const { gl, quad, sourceTexture, width, height, longEdge, pool } = context;
    if (!this.cellComputeProgram || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.cellComputeProgram) {
      throw new Error('Failed to initialize Cell Compute Program');
    }

    const cellPixels = Math.max(2, Math.round(cellSizeNormalized * longEdge));
    const { gridX, gridY } = computeGridDimensions(width, height, cellPixels);

    const target = pool.acquire(gridX, gridY);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, gridX, gridY);
    gl.useProgram(this.cellComputeProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    gl.uniform2f(this.uCompImageSizeLoc, width, height);
    gl.uniform2f(this.uCompGridSizeLoc, gridX, gridY);
    gl.uniform2f(this.uCompCellSizeLoc, cellPixels, cellPixels);

    drawFullscreenQuad(gl, quad);

    return { target, gridX, gridY, cellPixels };
  }

  dispose(): void {
    if (this.gl && this.cellComputeProgram) {
      this.gl.deleteProgram(this.cellComputeProgram);
    }
    this.cellComputeProgram = null;
    this.gl = null;
  }
}

export const pixelSubsystemRenderer = new PixelSubsystemRenderer();
