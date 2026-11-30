/**
 * Sentry Datamosh / Block Glitch Effect (Category: GLITCH)
 *
 * Simulates digital compression macroblock corruption, horizontal slice tearing,
 * and localized chromatic block displacement.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { BlockGlitchParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const BLOCK_GLITCH_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const BLOCK_GLITCH_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_blockSize;
uniform float u_corruption;
uniform float u_displacement;
uniform float u_colorDrift;
uniform uint u_seed;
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
  float size = max(0.005, u_blockSize);
  uvec2 blockCoord = uvec2(floor(v_texCoord / size));

  // 1. Block corruption probability
  float blockHash = uintToFloat(pcgHash(blockCoord, u_seed));
  float isCorrupt = step(1.0 - u_corruption, blockHash);

  // 2. Horizontal slice glitch (random row bands that tear across)
  uint row = blockCoord.y;
  float rowHash = uintToFloat(pcgHash(uvec2(row, 1337u), u_seed));
  float isRowCorrupt = step(1.0 - (u_corruption * 0.4), rowHash);

  // Displacement vector
  float shiftDirection = uintToFloat(pcgHash(blockCoord + uvec2(17u, 43u), u_seed)) - 0.5;
  float rowShiftDirection = rowHash - 0.5;

  float shiftAmount = (isCorrupt * shiftDirection + isRowCorrupt * rowShiftDirection * 1.5) * u_displacement;
  vec2 targetUv = vec2(clamp(v_texCoord.x + shiftAmount, 0.0, 1.0), v_texCoord.y);

  // 3. Localized RGB Drift in corrupted blocks
  float drift = (isCorrupt + isRowCorrupt) * u_colorDrift * 0.02;
  vec2 uvR = vec2(clamp(targetUv.x + drift, 0.0, 1.0), targetUv.y);
  vec2 uvG = targetUv;
  vec2 uvB = vec2(clamp(targetUv.x - drift, 0.0, 1.0), targetUv.y);

  float r = texture(u_source, uvR).r;
  float g = texture(u_source, uvG).g;
  float b = texture(u_source, uvB).b;
  float a = texture(u_source, uvG).a;

  fragColor = vec4(r, g, b, a);
}
`;

export class BlockGlitchEffect implements EffectDefinition<BlockGlitchParams> {
  readonly id = 'block_glitch';
  readonly category = 'GLITCH' as const;
  readonly label = 'Block Glitch';
  readonly description = 'Digital compression macroblock displacement and RGB drift';

  readonly defaultParams: BlockGlitchParams = {
    kind: 'block_glitch',
    blockSize: 0.05,
    corruption: 0.35,
    displacement: 0.08,
    colorDrift: 0.4,
    seed: 12345,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'blockSize',
      label: 'Block Size',
      min: 0.01,
      max: 0.2,
      step: 0.005,
      default: 0.05,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'corruption',
      label: 'Corruption Rate',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.35,
    },
    {
      type: 'slider',
      key: 'displacement',
      label: 'Shift Distance',
      min: 0.0,
      max: 0.2,
      step: 0.005,
      default: 0.08,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'colorDrift',
      label: 'Color Drift',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.4,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uBlockSizeLoc: WebGLUniformLocation | null = null;
  private uCorruptionLoc: WebGLUniformLocation | null = null;
  private uDisplacementLoc: WebGLUniformLocation | null = null;
  private uColorDriftLoc: WebGLUniformLocation | null = null;
  private uSeedLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, BLOCK_GLITCH_VS, BLOCK_GLITCH_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uBlockSizeLoc = gl.getUniformLocation(this.program, 'u_blockSize');
    this.uCorruptionLoc = gl.getUniformLocation(this.program, 'u_corruption');
    this.uDisplacementLoc = gl.getUniformLocation(this.program, 'u_displacement');
    this.uColorDriftLoc = gl.getUniformLocation(this.program, 'u_colorDrift');
    this.uSeedLoc = gl.getUniformLocation(this.program, 'u_seed');
  }

  render(context: EffectRenderContext, params: BlockGlitchParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.uniform1f(this.uBlockSizeLoc, params.blockSize);
    gl.uniform1f(this.uCorruptionLoc, params.corruption);
    gl.uniform1f(this.uDisplacementLoc, params.displacement);
    gl.uniform1f(this.uColorDriftLoc, params.colorDrift);
    gl.uniform1ui(this.uSeedLoc, (params.seed || 12345) >>> 0);

    drawFullscreenQuad(gl, quad);
  }

  dispose(gl?: WebGL2RenderingContext): void {
    if (gl && this.program) {
      gl.deleteProgram(this.program);
    }
    this.program = null;
  }
}
