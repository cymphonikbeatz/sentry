/**
 * GLSL Layer Blend Engine for WebGL2
 *
 * Implements 6 standard blend modes (Normal, Multiply, Screen, Overlay, Lighten, Soft Light)
 * with support for Perceptual (sRGB) and Linear blend spaces.
 */

import { BlendMode, BlendSpace } from '../layers/types';
import { createProgram } from './shader';
import { QuadGeometry, drawFullscreenQuad } from './quad';

const BLEND_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const BLEND_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;

uniform sampler2D u_backdrop; // Current accumulation (linear light)
uniform sampler2D u_source;   // Active layer output (linear light)
uniform sampler2D u_mask;     // Optional layer mask (R8 single-channel)
uniform bool u_hasMask;
uniform bool u_maskInverted;
uniform float u_maskDensity;  // 0.0 .. 1.0 (default 1.0)
uniform float u_opacity;     // 0.0 .. 1.0
uniform int u_blendMode;     // 0: Normal, 1: Multiply, 2: Screen, 3: Overlay, 4: Lighten, 5: Soft Light
uniform int u_blendSpace;    // 0: Perceptual (sRGB), 1: Linear

out vec4 fragColor;

float srgbToLinearCh(float c) {
  return (c <= 0.04045) ? (c / 12.92) : pow((c + 0.055) / 1.055, 2.4);
}

vec3 srgbToLinear(vec3 c) {
  return vec3(srgbToLinearCh(c.r), srgbToLinearCh(c.g), srgbToLinearCh(c.b));
}

float linearToSrgbCh(float c) {
  c = max(0.0, c);
  return (c <= 0.0031308) ? (c * 12.92) : (1.055 * pow(c, 1.0 / 2.4) - 0.055);
}

vec3 linearToSrgb(vec3 c) {
  return vec3(linearToSrgbCh(c.r), linearToSrgbCh(c.g), linearToSrgbCh(c.b));
}

// Blend Mode Formulas
vec3 blendNormal(vec3 B, vec3 S) {
  return S;
}

vec3 blendMultiply(vec3 B, vec3 S) {
  return B * S;
}

vec3 blendScreen(vec3 B, vec3 S) {
  return B + S - (B * S);
}

float overlayCh(float b, float s) {
  return (b <= 0.5) ? (2.0 * b * s) : (1.0 - 2.0 * (1.0 - b) * (1.0 - s));
}

vec3 blendOverlay(vec3 B, vec3 S) {
  return vec3(overlayCh(B.r, S.r), overlayCh(B.g, S.g), overlayCh(B.b, S.b));
}

vec3 blendLighten(vec3 B, vec3 S) {
  return max(B, S);
}

float softLightCh(float b, float s) {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  } else {
    float d = (b <= 0.25) ? (((16.0 * b - 12.0) * b + 4.0) * b) : sqrt(b);
    return b + (2.0 * s - 1.0) * (d - b);
  }
}

vec3 blendSoftLight(vec3 B, vec3 S) {
  return vec3(softLightCh(B.r, S.r), softLightCh(B.g, S.g), softLightCh(B.b, S.b));
}

vec3 applyBlend(int mode, vec3 B, vec3 S) {
  switch (mode) {
    case 0: return blendNormal(B, S);
    case 1: return blendMultiply(B, S);
    case 2: return blendScreen(B, S);
    case 3: return blendOverlay(B, S);
    case 4: return blendLighten(B, S);
    case 5: return blendSoftLight(B, S);
    default: return blendNormal(B, S);
  }
}

void main() {
  vec4 B_raw = texture(u_backdrop, v_texCoord);
  vec4 S_raw = texture(u_source, v_texCoord);

  vec3 B_lin = B_raw.rgb;
  vec3 S_lin = S_raw.rgb;

  float maskFactor = 1.0;
  if (u_hasMask) {
    float m = texture(u_mask, v_texCoord).r;
    float rawMask = u_maskInverted ? (1.0 - m) : m;
    maskFactor = mix(1.0, rawMask, clamp(u_maskDensity, 0.0, 1.0));
  }
  float effectiveOpacity = clamp(u_opacity * maskFactor * S_raw.a, 0.0, 1.0);

  if (u_blendSpace == 0) {
    // Perceptual space: convert to sRGB [0, 1], blend, interpolate opacity, convert to linear
    vec3 B_srgb = clamp(linearToSrgb(B_lin), 0.0, 1.0);
    vec3 S_srgb = clamp(linearToSrgb(S_lin), 0.0, 1.0);

    vec3 blended_srgb = applyBlend(u_blendMode, B_srgb, S_srgb);
    vec3 mixed_srgb = mix(B_srgb, blended_srgb, effectiveOpacity);

    fragColor = vec4(srgbToLinear(mixed_srgb), 1.0);
  } else {
    // Linear space: blend directly in linear light, values may exceed 1.0 (unclamped HDR)
    vec3 blended_lin = applyBlend(u_blendMode, B_lin, S_lin);
    vec3 mixed_lin = mix(B_lin, blended_lin, effectiveOpacity);

    fragColor = vec4(mixed_lin, 1.0);
  }
}
`;

export function blendModeToInt(mode: BlendMode): number {
  switch (mode) {
    case 'Normal':
      return 0;
    case 'Multiply':
      return 1;
    case 'Screen':
      return 2;
    case 'Overlay':
      return 3;
    case 'Lighten':
      return 4;
    case 'Soft Light':
      return 5;
    default:
      return 0;
  }
}

export class BlendRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;

  // Cached uniform locations
  private uBackdropLoc: WebGLUniformLocation | null;
  private uSourceLoc: WebGLUniformLocation | null;
  private uMaskLoc: WebGLUniformLocation | null;
  private uHasMaskLoc: WebGLUniformLocation | null;
  private uMaskInvertedLoc: WebGLUniformLocation | null;
  private uMaskDensityLoc: WebGLUniformLocation | null;
  private uOpacityLoc: WebGLUniformLocation | null;
  private uBlendModeLoc: WebGLUniformLocation | null;
  private uBlendSpaceLoc: WebGLUniformLocation | null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, BLEND_VS, BLEND_FS);
    this.uBackdropLoc = gl.getUniformLocation(this.program, 'u_backdrop');
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uMaskLoc = gl.getUniformLocation(this.program, 'u_mask');
    this.uHasMaskLoc = gl.getUniformLocation(this.program, 'u_hasMask');
    this.uMaskInvertedLoc = gl.getUniformLocation(this.program, 'u_maskInverted');
    this.uMaskDensityLoc = gl.getUniformLocation(this.program, 'u_maskDensity');
    this.uOpacityLoc = gl.getUniformLocation(this.program, 'u_opacity');
    this.uBlendModeLoc = gl.getUniformLocation(this.program, 'u_blendMode');
    this.uBlendSpaceLoc = gl.getUniformLocation(this.program, 'u_blendSpace');
  }

  blend(
    backdropTexture: WebGLTexture,
    sourceTexture: WebGLTexture,
    targetFramebuffer: WebGLFramebuffer,
    quad: QuadGeometry,
    width: number,
    height: number,
    opacity: number,
    blendMode: BlendMode,
    blendSpace: BlendSpace,
    maskTexture: WebGLTexture | null = null,
    maskInverted: boolean = false,
    maskDensity: number = 1.0
  ): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);

    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, backdropTexture);
    if (this.uBackdropLoc !== null) {
      gl.uniform1i(this.uBackdropLoc, 0);
    }

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc !== null) {
      gl.uniform1i(this.uSourceLoc, 1);
    }

    if (maskTexture && this.uMaskLoc !== null) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, maskTexture);
      gl.uniform1i(this.uMaskLoc, 2);
      if (this.uHasMaskLoc) gl.uniform1i(this.uHasMaskLoc, 1);
      if (this.uMaskInvertedLoc) gl.uniform1i(this.uMaskInvertedLoc, maskInverted ? 1 : 0);
      if (this.uMaskDensityLoc) gl.uniform1f(this.uMaskDensityLoc, maskDensity);
    } else {
      if (this.uHasMaskLoc) gl.uniform1i(this.uHasMaskLoc, 0);
      if (this.uMaskInvertedLoc) gl.uniform1i(this.uMaskInvertedLoc, 0);
      if (this.uMaskDensityLoc) gl.uniform1f(this.uMaskDensityLoc, 1.0);
    }

    if (this.uOpacityLoc !== null) {
      gl.uniform1f(this.uOpacityLoc, Math.max(0, Math.min(1, opacity)));
    }

    if (this.uBlendModeLoc !== null) {
      gl.uniform1i(this.uBlendModeLoc, blendModeToInt(blendMode));
    }

    if (this.uBlendSpaceLoc !== null) {
      gl.uniform1i(this.uBlendSpaceLoc, blendSpace === 'perceptual' ? 0 : 1);
    }

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}

