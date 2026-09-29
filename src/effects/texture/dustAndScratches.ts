/**
 * Sentry Dust & Scratches Procedural Texture Effect (Category: TEXTURE, Phase 4)
 *
 * Procedural, seed-varied like Grain.
 * - Scratches: thin, sparse, randomly angled tapered line segments (variable width/count/angle-jitter/seed).
 * - Dust: sparse soft-edged specks, size/density sliders, seed.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { DustAndScratchesParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const DUST_SCRATCHES_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DUST_SCRATCHES_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_dustDensity;   // 0.0 .. 1.0
uniform float u_dustSize;      // In pixels (e.g. 1.0 .. 5.0)
uniform int u_scratchCount;    // 0 .. 50
uniform float u_scratchWidth;  // In pixels (0.5 .. 4.0)
uniform float u_scratchJitter; // 0.0 .. 1.0
uniform float u_seed;
uniform vec2 u_resolution;
out vec4 fragColor;

// Gold noise pseudo-random hash
float hash1(vec2 p, float s) {
  return fract(sin(dot(p + vec2(s * 17.13, s * 43.19), vec2(12.9898, 78.233))) * 43758.5453);
}

vec2 hash2(vec2 p, float s) {
  float h1 = hash1(p, s);
  float h2 = hash1(p + vec2(127.1, 311.7), s + 1.0);
  return vec2(h1, h2);
}

// Distance to 2D line segment [a, b] with point p
float distToSegment(vec2 p, vec2 a, vec2 b, out float t) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float lenSq = dot(ba, ba);
  t = lenSq > 1e-6 ? clamp(dot(pa, ba) / lenSq, 0.0, 1.0) : 0.0;
  return length(pa - ba * t);
}

void main() {
  vec4 color = texture(u_source, v_texCoord);
  vec2 pixelPos = v_texCoord * u_resolution;

  // 1. Procedural Dust Specks (Grid-cellular distribution)
  float dustIntensity = 0.0;
  if (u_dustDensity > 0.001) {
    float cellSize = 32.0;
    vec2 cell = floor(pixelPos / cellSize);

    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 neighbor = cell + vec2(float(x), float(y));
        float spawnChance = hash1(neighbor, u_seed);
        if (spawnChance < u_dustDensity * 0.4) {
          vec2 offset = hash2(neighbor + vec2(3.1, 7.3), u_seed) * cellSize;
          vec2 speckCenter = neighbor * cellSize + offset;
          float speckDist = length(pixelPos - speckCenter);
          float speckRadius = u_dustSize * (0.5 + 0.8 * hash1(neighbor + vec2(5.5, 9.9), u_seed));
          float falloff = exp(-speckDist * speckDist / (2.0 * speckRadius * speckRadius));
          dustIntensity += falloff * (0.4 + 0.6 * hash1(neighbor + vec2(8.8, 2.2), u_seed));
        }
      }
    }
  }

  // 2. Procedural Scratches (Tapered Line Segments)
  float scratchIntensity = 0.0;
  int count = min(u_scratchCount, 50);

  for (int i = 0; i < count; i++) {
    float fi = float(i) + 1.0;
    vec2 randStart = hash2(vec2(fi * 13.7, fi * 31.9), u_seed);
    vec2 p1 = randStart * u_resolution;

    // Angle and length with jitter
    float angleBase = 1.5708; // Mostly vertical film drag scratches
    float angleNoise = (hash1(vec2(fi * 23.1, fi * 47.3), u_seed) - 0.5) * 2.0 * u_scratchJitter * 0.8;
    float angle = angleBase + angleNoise;

    float len = (0.05 + 0.25 * hash1(vec2(fi * 71.3, fi * 89.1), u_seed)) * u_resolution.y;
    vec2 dir = vec2(cos(angle), sin(angle));
    vec2 p2 = p1 + dir * len;

    float t;
    float dist = distToSegment(pixelPos, p1, p2, t);

    // Tapering along the length of the scratch (starts and ends thin)
    float taper = sin(t * 3.14159265);
    float width = max(0.4, u_scratchWidth * taper);

    if (dist < width * 2.5) {
      float crossFalloff = exp(-dist * dist / (2.0 * width * width));
      float opacity = 0.5 + 0.5 * hash1(vec2(fi * 55.5, fi * 99.9), u_seed);
      scratchIntensity = max(scratchIntensity, crossFalloff * opacity * taper);
    }
  }

  // Blend scratches (mostly bright hair lines) and dust (semi-translucent film specks)
  vec3 outRgb = color.rgb;
  // Hairline scratches add light to negative
  outRgb += vec3(scratchIntensity * 0.75);
  // Dust particles add soft specks
  outRgb = mix(outRgb, vec3(min(1.0, outRgb.r + 0.6)), clamp(dustIntensity * 0.7, 0.0, 1.0));

  fragColor = vec4(clamp(outRgb, 0.0, 1.0), color.a);
}
`;

export class DustAndScratchesEffect implements EffectDefinition<DustAndScratchesParams> {
  readonly id = 'dust_and_scratches';
  readonly category = 'TEXTURE' as const;
  readonly label = 'Dust & Scratches';
  readonly description = 'Procedural film scratches and soft-edged dust specks.';

  readonly defaultParams: DustAndScratchesParams = {
    kind: 'dust_and_scratches',
    dustDensity: 30,
    dustSize: 1.5,
    scratchCount: 12,
    scratchWidth: 1.2,
    scratchJitter: 0.6,
    seed: 42,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'dustDensity',
      label: 'Dust Density',
      min: 0,
      max: 100,
      step: 1,
      default: 30,
      unit: '%',
    },
    {
      type: 'slider',
      key: 'dustSize',
      label: 'Dust Size',
      min: 0.5,
      max: 5.0,
      step: 0.1,
      default: 1.5,
      unit: 'px',
    },
    {
      type: 'slider',
      key: 'scratchCount',
      label: 'Scratch Count',
      min: 0,
      max: 50,
      step: 1,
      default: 12,
    },
    {
      type: 'slider',
      key: 'scratchWidth',
      label: 'Scratch Width',
      min: 0.5,
      max: 4.0,
      step: 0.1,
      default: 1.2,
      unit: 'px',
    },
    {
      type: 'slider',
      key: 'scratchJitter',
      label: 'Angle Jitter',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.6,
    },
    {
      type: 'slider',
      key: 'seed',
      label: 'Random Seed',
      min: 0,
      max: 100000,
      step: 1,
      default: 42,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uDustDensityLoc: WebGLUniformLocation | null = null;
  private uDustSizeLoc: WebGLUniformLocation | null = null;
  private uScratchCountLoc: WebGLUniformLocation | null = null;
  private uScratchWidthLoc: WebGLUniformLocation | null = null;
  private uScratchJitterLoc: WebGLUniformLocation | null = null;
  private uSeedLoc: WebGLUniformLocation | null = null;
  private uResolutionLoc: WebGLUniformLocation | null = null;

  render(context: EffectRenderContext, params: DustAndScratchesParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;

    if (!this.program) {
      this.program = createProgram(gl, DUST_SCRATCHES_VS, DUST_SCRATCHES_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uDustDensityLoc = gl.getUniformLocation(this.program, 'u_dustDensity');
      this.uDustSizeLoc = gl.getUniformLocation(this.program, 'u_dustSize');
      this.uScratchCountLoc = gl.getUniformLocation(this.program, 'u_scratchCount');
      this.uScratchWidthLoc = gl.getUniformLocation(this.program, 'u_scratchWidth');
      this.uScratchJitterLoc = gl.getUniformLocation(this.program, 'u_scratchJitter');
      this.uSeedLoc = gl.getUniformLocation(this.program, 'u_seed');
      this.uResolutionLoc = gl.getUniformLocation(this.program, 'u_resolution');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);

    if (this.uDustDensityLoc) gl.uniform1f(this.uDustDensityLoc, params.dustDensity / 100.0);
    if (this.uDustSizeLoc) gl.uniform1f(this.uDustSizeLoc, params.dustSize);
    if (this.uScratchCountLoc) gl.uniform1i(this.uScratchCountLoc, params.scratchCount);
    if (this.uScratchWidthLoc) gl.uniform1f(this.uScratchWidthLoc, params.scratchWidth);
    if (this.uScratchJitterLoc) gl.uniform1f(this.uScratchJitterLoc, params.scratchJitter);
    if (this.uSeedLoc) gl.uniform1f(this.uSeedLoc, params.seed);
    if (this.uResolutionLoc) gl.uniform2f(this.uResolutionLoc, width, height);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
  }
}
