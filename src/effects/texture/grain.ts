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

// Generates a standard normal Gaussian random variable N(0, 1) using Box-Muller transform
float gaussianNoise(vec2 uv, float cellSize, uint seedOffset) {
  uvec2 cell = uvec2(uv / cellSize);
  float u1 = max(0.000001, uintToFloat(pcgHash(cell, u_seed + seedOffset)));
  float u2 = uintToFloat(pcgHash(cell + uvec2(1917u, 3783u), u_seed + seedOffset));
  return sqrt(-2.0 * log(u1)) * cos(6.28318530718 * u2);
}

void main() {
  vec4 src = texture(u_source, v_texCoord);

  // Base cell size defined in normalized image UV space
  float cellSize = max(0.0005, u_size);

  // 1. Multi-Octave Gaussian Noise (Priority 5: clumping variation toward finer detail)
  // Octave 0: fine grain (scale 1.0, weight 0.58)
  // Octave 1: medium emulsion clump (scale 1.85, weight 0.28)
  // Octave 2: coarse emulsion cluster (scale 3.4, weight 0.14)
  float g0 = gaussianNoise(v_texCoord, cellSize, 0u);
  float g1 = gaussianNoise(v_texCoord, cellSize * 1.85, 1013904223u);
  float g2 = gaussianNoise(v_texCoord, cellSize * 3.40, 2027808446u);
  float lumaNoise = g0 * 0.58 + g1 * 0.28 + g2 * 0.14;

  // 2. Subtle Per-Channel Chromatic Noise (Priority 5: dye-cloud micro-variation)
  float gR = gaussianNoise(v_texCoord, cellSize * 1.15, 3041712669u);
  float gG = gaussianNoise(v_texCoord, cellSize * 1.15, 4055616892u);
  float gB = gaussianNoise(v_texCoord, cellSize * 1.15, 5069521115u);
  vec3 chromaNoise = vec3(gR, gG, gB);
  vec3 totalNoise = mix(vec3(lumaNoise), chromaNoise, 0.15);

  // 3. Film Luminance Response Curve (Priority 5: suppresses grain in deep blacks and blown whites)
  float lum = clamp(dot(src.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  float shadowFactor = smoothstep(0.01, 0.22, lum);
  float highlightFactor = 1.0 - smoothstep(0.78, 0.99, lum);
  float midtoneResponse = shadowFactor * highlightFactor;
  float response = mix(1.0, midtoneResponse, u_luminanceResponse);

  // Apply grain perturbation in linear light
  vec3 delta = totalNoise * (u_amount * response * 0.25);
  vec3 result = clamp(src.rgb + delta, 0.0, 1.0);

  fragColor = vec4(result, src.a);
}
`;

/**
 * Pure reference evaluation of upgraded multi-octave chromatic grain for tests and parity checks
 */
export function evaluateGrainNoise(
  uv: { u: number; v: number },
  sourceRgb: [number, number, number],
  params: { amount: number; size: number; seed: number; luminanceResponse: number }
): [number, number, number] {
  function pcgHashTs(x: number, y: number, seed: number): number {
    let state = (Math.imul(x >>> 0, 747796405) + Math.imul(y >>> 0, 2891336453) + Math.imul(seed >>> 0, 1013904223) + 2891336453) >>> 0;
    let word = (Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737)) >>> 0;
    return ((word >>> 22) ^ word) >>> 0;
  }

  function uintToFloatTs(m: number): number {
    return (m >>> 0) * (1.0 / 4294967296.0);
  }

  function gaussianTs(u: number, v: number, cellSize: number, seedOffset: number): number {
    const cx = Math.floor(u / cellSize) >>> 0;
    const cy = Math.floor(v / cellSize) >>> 0;
    const seed = (params.seed + seedOffset) >>> 0;
    const u1 = Math.max(0.000001, uintToFloatTs(pcgHashTs(cx, cy, seed)));
    const u2 = uintToFloatTs(pcgHashTs((cx + 1917) >>> 0, (cy + 3783) >>> 0, seed));
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(6.28318530718 * u2);
  }

  const cellSize = Math.max(0.0005, params.size);

  const g0 = gaussianTs(uv.u, uv.v, cellSize, 0);
  const g1 = gaussianTs(uv.u, uv.v, cellSize * 1.85, 1013904223);
  const g2 = gaussianTs(uv.u, uv.v, cellSize * 3.4, 2027808446);
  const lumaNoise = g0 * 0.58 + g1 * 0.28 + g2 * 0.14;

  const gR = gaussianTs(uv.u, uv.v, cellSize * 1.15, 3041712669);
  const gG = gaussianTs(uv.u, uv.v, cellSize * 1.15, 4055616892);
  const gB = gaussianTs(uv.u, uv.v, cellSize * 1.15, 5069521115);

  const totalR = lumaNoise * 0.85 + gR * 0.15;
  const totalG = lumaNoise * 0.85 + gG * 0.15;
  const totalB = lumaNoise * 0.85 + gB * 0.15;

  const lum = Math.max(0, Math.min(1, sourceRgb[0] * 0.2126 + sourceRgb[1] * 0.7152 + sourceRgb[2] * 0.0722));
  const shadowFactor = Math.max(0, Math.min(1, (lum - 0.01) / (0.22 - 0.01)));
  const highlightFactor = 1.0 - Math.max(0, Math.min(1, (lum - 0.78) / (0.99 - 0.78)));
  const midtoneResponse = shadowFactor * highlightFactor;
  const response = 1.0 * (1.0 - params.luminanceResponse) + midtoneResponse * params.luminanceResponse;

  const scale = params.amount * response * 0.25;
  return [
    Math.max(0, Math.min(1, sourceRgb[0] + totalR * scale)),
    Math.max(0, Math.min(1, sourceRgb[1] + totalG * scale)),
    Math.max(0, Math.min(1, sourceRgb[2] + totalB * scale)),
  ];
}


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
