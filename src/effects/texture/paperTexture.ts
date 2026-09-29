/**
 * Sentry Paper / Canvas Procedural Texture Effect (Category: TEXTURE, Phase 4)
 *
 * Procedural fine surface texture distinct from Grain:
 * - Directional fiber pattern using anisotropic multi-octave noise.
 * - Low contrast, subtle organic relief.
 * - Soft overlay/multiply blend in physical linear light.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { PaperTextureParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const PAPER_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const PAPER_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_strength;   // 0.0 .. 1.0
uniform float u_scale;      // 0.5 .. 5.0
uniform float u_fiberAngle; // in radians
uniform vec2 u_resolution;
out vec4 fragColor;

// Pseudo-random 2D hash
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// 2D Value Noise
float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash21(i + vec2(0.0, 0.0));
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Directional anisotropic fiber noise
float fiberNoise(vec2 uv, float angle) {
  // Rotate coordinates along fiber angle
  float cosA = cos(angle);
  float sinA = sin(angle);
  mat2 rot = mat2(cosA, -sinA, sinA, cosA);
  vec2 p = rot * uv;

  // Stretch coordinate horizontally to create long, fine parallel fibers
  p.x *= 0.12;
  p.y *= 1.8;

  // 3-octave FBM
  float val = 0.0;
  float amp = 0.55;
  vec2 freq = p;

  for (int i = 0; i < 3; i++) {
    val += noise2d(freq) * amp;
    freq *= 2.15;
    amp *= 0.45;
  }

  // Cross fibers (perpendicular subtle grain)
  vec2 pCross = rot * uv;
  pCross.x *= 1.6;
  pCross.y *= 0.15;
  float crossVal = noise2d(pCross * 1.5) * 0.25;

  return (val + crossVal) * 0.8;
}

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Resolution-normalized coordinate space
  vec2 uv = v_texCoord * u_resolution * (u_scale * 0.008);

  // Compute paper fibers (centered around 1.0)
  float rawFiber = fiberNoise(uv, u_fiberAngle);
  // Center around 0.0, low contrast
  float fiberRelief = (rawFiber - 0.5) * u_strength * 0.45;

  // Subtle paper weave multiplier in physical linear light
  vec3 outRgb = color.rgb * (1.0 + fiberRelief);

  fragColor = vec4(clamp(outRgb, 0.0, 1.0), color.a);
}
`;

export class PaperTextureEffect implements EffectDefinition<PaperTextureParams> {
  readonly id = 'paper_texture';
  readonly category = 'TEXTURE' as const;
  readonly label = 'Paper Texture';
  readonly description = 'Procedural organic paper fibers and canvas weave.';

  readonly defaultParams: PaperTextureParams = {
    kind: 'paper_texture',
    strength: 0.35,
    scale: 1.8,
    fiberAngle: 35,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'strength',
      label: 'Strength',
      min: 0.0,
      max: 1.0,
      step: 0.02,
      default: 0.35,
    },
    {
      type: 'slider',
      key: 'scale',
      label: 'Scale',
      min: 0.5,
      max: 5.0,
      step: 0.1,
      default: 1.8,
    },
    {
      type: 'slider',
      key: 'fiberAngle',
      label: 'Fiber Angle',
      min: 0,
      max: 180,
      step: 1,
      default: 35,
      unit: '°',
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uStrengthLoc: WebGLUniformLocation | null = null;
  private uScaleLoc: WebGLUniformLocation | null = null;
  private uFiberAngleLoc: WebGLUniformLocation | null = null;
  private uResolutionLoc: WebGLUniformLocation | null = null;

  render(context: EffectRenderContext, params: PaperTextureParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;

    if (!this.program) {
      this.program = createProgram(gl, PAPER_VS, PAPER_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uStrengthLoc = gl.getUniformLocation(this.program, 'u_strength');
      this.uScaleLoc = gl.getUniformLocation(this.program, 'u_scale');
      this.uFiberAngleLoc = gl.getUniformLocation(this.program, 'u_fiberAngle');
      this.uResolutionLoc = gl.getUniformLocation(this.program, 'u_resolution');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);

    if (this.uStrengthLoc) gl.uniform1f(this.uStrengthLoc, params.strength);
    if (this.uScaleLoc) gl.uniform1f(this.uScaleLoc, params.scale);
    if (this.uFiberAngleLoc) gl.uniform1f(this.uFiberAngleLoc, (params.fiberAngle * Math.PI) / 180.0);
    if (this.uResolutionLoc) gl.uniform2f(this.uResolutionLoc, width, height);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
  }
}
