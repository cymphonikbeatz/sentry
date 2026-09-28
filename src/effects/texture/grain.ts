/**
 * Sentry Procedural Gaussian Grain Effect (Category: TEXTURE)
 *
 * Generates Gaussian-distributed noise using a bit-identical PCG integer hash in image space,
 * ensuring identical grain scale across interactive preview and 2x export.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { GrainParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const GRAIN_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const GRAIN_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_amount;
uniform float u_size;
uniform uint u_seed;
uniform float u_luminanceResponse; // 0 = uniform, 1 = concentrated in midtones
out vec4 fragColor;

// PCG integer hash (uint, GLSL ES 3.00)
uint pcgHash(uvec2 v, uint seed) {
  uint state = v.x * 747796405u + v.y * 2891336453u + seed * 1013904223u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float uintToFloat(uint m) {
  return float(m) * (1.0 / 4294967296.0);
}

void main() {
  vec4 src = texture(u_source, v_texCoord);

  // Discrete cells defined in normalized image space: constant size regardless of preview vs export
  float cellSize = max(0.0005, u_size);
  uvec2 cell = uvec2(v_texCoord / cellSize);

  // Generate 2 independent uniform random floats for Box-Muller Gaussian transform
  float u1 = max(0.00001, uintToFloat(pcgHash(cell, u_seed)));
  float u2 = uintToFloat(pcgHash(cell + uvec2(1917u, 3783u), u_seed));

  // Box-Muller transform producing true standard normal Gaussian distribution N(0, 1)
  float gaussian = sqrt(-2.0 * log(u1)) * cos(6.28318530718 * u2);

  // Luminance response curve: strongest in midtones
  float lum = dot(src.rgb, vec3(0.2126, 0.7152, 0.0722));
  float midtoneWeight = 4.0 * lum * (1.0 - lum);
  float response = mix(1.0, clamp(midtoneWeight, 0.0, 1.0), u_luminanceResponse);

  // Apply grain perturbation in linear light
  float delta = gaussian * u_amount * response * 0.25;
  vec3 result = clamp(src.rgb + delta, 0.0, 1.0);

  fragColor = vec4(result, src.a);
}
`;

export class GrainEffect implements EffectDefinition<GrainParams> {
  readonly id = 'grain';
  readonly category = 'TEXTURE' as const;
  readonly label = 'Grain';
  readonly description = 'Physical image-space Gaussian film grain with luminance response';

  readonly defaultParams: GrainParams = {
    kind: 'grain',
    amount: 0.45,
    size: 0.002, // 2px reference at 1000px long edge
    seed: 1337,
    luminanceResponse: 0.5,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'amount',
      label: 'Grain Amount',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.45,
    },
    {
      type: 'slider',
      key: 'size',
      label: 'Grain Size',
      min: 0.001,
      max: 0.01,
      step: 0.0005,
      default: 0.002,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'luminanceResponse',
      label: 'Midtone Curve',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
  ];

  private program: WebGLProgram | null = null;
  private uAmountLoc: WebGLUniformLocation | null = null;
  private uSizeLoc: WebGLUniformLocation | null = null;
  private uSeedLoc: WebGLUniformLocation | null = null;
  private uLumResponseLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, GRAIN_VS, GRAIN_FS);
    this.uAmountLoc = gl.getUniformLocation(this.program, 'u_amount');
    this.uSizeLoc = gl.getUniformLocation(this.program, 'u_size');
    this.uSeedLoc = gl.getUniformLocation(this.program, 'u_seed');
    this.uLumResponseLoc = gl.getUniformLocation(this.program, 'u_luminanceResponse');
  }

  render(context: EffectRenderContext, params: GrainParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, seed } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    const activeSeed = params.seed !== undefined ? params.seed : seed;

    if (this.uAmountLoc) gl.uniform1f(this.uAmountLoc, params.amount);
    if (this.uSizeLoc) gl.uniform1f(this.uSizeLoc, params.size);
    if (this.uSeedLoc) gl.uniform1ui(this.uSeedLoc, activeSeed >>> 0);
    if (this.uLumResponseLoc) gl.uniform1f(this.uLumResponseLoc, params.luminanceResponse);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
