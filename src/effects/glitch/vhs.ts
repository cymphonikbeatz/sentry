/**
 * Sentry VHS Tape Damage Effect (Category: GLITCH)
 *
 * Simulates analog VCR tape tracking jitter, chroma horizontal bleed,
 * head switching tear at the bottom of the frame, and RF noise.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { VhsParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const VHS_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const VHS_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_jitter;
uniform float u_colorBleed;
uniform float u_tapeNoise;
uniform float u_headSwitching;
uniform uint u_seed;
uniform vec2 u_resolution;
out vec4 fragColor;

// PCG integer hash (GLSL ES 3.00)
uint pcgHash(uvec2 v, uint seed) {
  uint state = v.x * 747796405u + v.y * 2891336453u + seed * 1013904223u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float uintToFloat(uint m) {
  return float(m) * (1.0 / 4294967296.0);
}

void main() {
  float yPixel = v_texCoord.y * u_resolution.y;
  uint row = uint(floor(yPixel));

  // 1. Head switching distortion band (bottom of screen)
  float bottomThreshold = u_headSwitching * 0.08;
  float inHeadSwitchBand = step(v_texCoord.y, bottomThreshold);
  float headSwitchShift = 0.0;
  if (inHeadSwitchBand > 0.5) {
    float bandProgress = (bottomThreshold - v_texCoord.y) / max(0.001, bottomThreshold);
    float noiseVal = uintToFloat(pcgHash(uvec2(row, 991u), u_seed));
    headSwitchShift = (noiseVal - 0.5) * 0.12 * bandProgress;
  }

  // 2. Horizontal scanline jitter
  float rowRandom = uintToFloat(pcgHash(uvec2(row, 0u), u_seed));
  float rowTrigger = step(0.88, rowRandom); // Intermittent jitter lines
  float jitterShift = (rowRandom - 0.5) * 0.04 * u_jitter * rowTrigger;

  float totalShiftX = jitterShift + headSwitchShift;
  vec2 shiftedUv = vec2(clamp(v_texCoord.x + totalShiftX, 0.0, 1.0), v_texCoord.y);

  // 3. YUV / Chroma horizontal smear (color bleed)
  float bleedDist = u_colorBleed * 0.012;
  vec2 uvR = vec2(clamp(shiftedUv.x - bleedDist, 0.0, 1.0), shiftedUv.y);
  vec2 uvG = shiftedUv;
  vec2 uvB = vec2(clamp(shiftedUv.x + bleedDist * 0.6, 0.0, 1.0), shiftedUv.y);

  float r = texture(u_source, uvR).r;
  float g = texture(u_source, uvG).g;
  float b = texture(u_source, uvB).b;
  float a = texture(u_source, uvG).a;

  vec3 rgb = vec3(r, g, b);

  // 4. Analog tape noise / dropout lines
  if (u_tapeNoise > 0.0) {
    uint px = uint(floor(v_texCoord.x * u_resolution.x));
    float staticNoise = uintToFloat(pcgHash(uvec2(px, row), u_seed + 12345u));
    // High-frequency analog snow
    float noiseMix = (staticNoise - 0.5) * u_tapeNoise * 0.35;
    rgb += vec3(noiseMix);
  }

  fragColor = vec4(clamp(rgb, 0.0, 1.0), a);
}
`;

export class VhsEffect implements EffectDefinition<VhsParams> {
  readonly id = 'vhs';
  readonly category = 'GLITCH' as const;
  readonly label = 'VHS Tape';
  readonly description = 'Analog tracking artifacts, chroma bleed, and head switching';

  readonly defaultParams: VhsParams = {
    kind: 'vhs',
    jitter: 0.35,
    colorBleed: 0.5,
    tapeNoise: 0.3,
    headSwitching: 0.4,
    seed: 12345,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'jitter',
      label: 'Line Jitter',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.35,
    },
    {
      type: 'slider',
      key: 'colorBleed',
      label: 'Chroma Bleed',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
    {
      type: 'slider',
      key: 'tapeNoise',
      label: 'Tape Noise',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.3,
    },
    {
      type: 'slider',
      key: 'headSwitching',
      label: 'Head Switching',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.4,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uJitterLoc: WebGLUniformLocation | null = null;
  private uColorBleedLoc: WebGLUniformLocation | null = null;
  private uTapeNoiseLoc: WebGLUniformLocation | null = null;
  private uHeadSwitchingLoc: WebGLUniformLocation | null = null;
  private uSeedLoc: WebGLUniformLocation | null = null;
  private uResolutionLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, VHS_VS, VHS_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uJitterLoc = gl.getUniformLocation(this.program, 'u_jitter');
    this.uColorBleedLoc = gl.getUniformLocation(this.program, 'u_colorBleed');
    this.uTapeNoiseLoc = gl.getUniformLocation(this.program, 'u_tapeNoise');
    this.uHeadSwitchingLoc = gl.getUniformLocation(this.program, 'u_headSwitching');
    this.uSeedLoc = gl.getUniformLocation(this.program, 'u_seed');
    this.uResolutionLoc = gl.getUniformLocation(this.program, 'u_resolution');
  }

  render(context: EffectRenderContext, params: VhsParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.uniform1f(this.uJitterLoc, params.jitter);
    gl.uniform1f(this.uColorBleedLoc, params.colorBleed);
    gl.uniform1f(this.uTapeNoiseLoc, params.tapeNoise);
    gl.uniform1f(this.uHeadSwitchingLoc, params.headSwitching);
    gl.uniform1ui(this.uSeedLoc, (params.seed || 12345) >>> 0);
    gl.uniform2f(this.uResolutionLoc, width, height);

    drawFullscreenQuad(gl, quad);
  }

  dispose(gl?: WebGL2RenderingContext): void {
    if (gl && this.program) {
      gl.deleteProgram(this.program);
    }
    this.program = null;
  }
}
