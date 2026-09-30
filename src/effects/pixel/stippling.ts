/**
 * Sentry Stippling Effect (Phase 6)
 *
 * Simulates ink stippling using randomized micro-dot clusters per cell.
 * Dot count and placement are driven by cell luminance and deterministic pseudo-random hash jitter.
 * Reuses the shared cell-sampling compute pass from PixelSubsystemRenderer.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { StipplingParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { pixelSubsystemRenderer, QUANTIZE_GLSL } from './pixelSubsystem';

const STIPPLING_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const STIPPLING_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform sampler2D u_cellTexture;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform float u_cellSize;
uniform float u_density;
uniform float u_dotSize;
uniform float u_jitter;
uniform bool u_invert;
uniform vec3 u_dotColor;
uniform vec3 u_backgroundColor;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  vec2 cellIndex = floor(pixelCoord / u_cellSize);
  cellIndex = clamp(cellIndex, vec2(0.0), u_gridSize - 1.0);
  vec2 cellUV = (cellIndex + 0.5) / u_gridSize;

  vec4 cellData = texture(u_cellTexture, cellUV);
  float percLum = cellData.a;
  float inkCoverage = u_invert ? percLum : (1.0 - percLum);

  // Local UV in [0..1] within the cell
  vec2 localUV = fract(pixelCoord / u_cellSize);

  // Base 16 sub-cell locations (4x4 grid) jittered deterministically
  const int MAX_DOTS = 16;
  float activeDotCount = clamp(inkCoverage * u_density * float(MAX_DOTS), 0.0, float(MAX_DOTS));

  float dotAccum = 0.0;
  float dotRadiusPx = max(0.6, u_dotSize * (0.85 + 0.45 * inkCoverage));

  for (int i = 0; i < MAX_DOTS; i++) {
    if (float(i) >= activeDotCount) break;

    int gx = i % 4;
    int gy = i / 4;
    vec2 baseSubPos = (vec2(float(gx) + 0.5, float(gy) + 0.5)) / 4.0;

    // Pseudo-random jitter offset from hash22
    vec2 randOffset = (hash22(cellIndex * 13.37 + vec2(float(i) * 7.19, float(i) * 3.41)) - 0.5) * u_jitter * 0.25;
    vec2 dotCenter = baseSubPos + randOffset;

    // Distance in physical pixels
    vec2 diffPx = (localUV - dotCenter) * u_cellSize;
    float dist = length(diffPx);

    float aa = 0.75;
    float dotAlpha = smoothstep(dotRadiusPx + aa, dotRadiusPx - aa, dist);
    dotAccum = max(dotAccum, dotAlpha);
  }

  vec3 finalColor = mix(u_backgroundColor, u_dotColor, dotAccum);
  fragColor = vec4(finalColor, 1.0);
}
`;

export class StipplingEffect implements EffectDefinition<StipplingParams> {
  readonly id = 'stippling' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Stippling';
  readonly description = 'Hand-drawn ink stippling with randomized micro-dot clusters';
  readonly defaultParams: StipplingParams = {
    kind: 'stippling',
    cellSize: 0.015,
    density: 1.0,
    dotSize: 1.2,
    jitter: 0.6,
    dotColor: '#000000',
    backgroundColor: '#ffffff',
    invert: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Stipple Cell Size',
      min: 0.005,
      max: 0.05,
      step: 0.001,
      default: 0.015,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'density',
      label: 'Ink Density',
      min: 0.2,
      max: 3.0,
      step: 0.1,
      default: 1.0,
    },
    {
      type: 'slider',
      key: 'dotSize',
      label: 'Dot Radius (px)',
      min: 0.5,
      max: 3.0,
      step: 0.1,
      default: 1.2,
    },
    {
      type: 'slider',
      key: 'jitter',
      label: 'Position Jitter',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.6,
    },
    {
      type: 'toggle',
      key: 'invert',
      label: 'Invert Density',
      default: false,
    },
    {
      type: 'color',
      key: 'dotColor',
      label: 'Ink Color',
      default: '#000000',
    },
    {
      type: 'color',
      key: 'backgroundColor',
      label: 'Paper Color',
      default: '#ffffff',
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uCellTextureLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uGridSizeLoc: WebGLUniformLocation | null = null;
  private uCellSizeLoc: WebGLUniformLocation | null = null;
  private uDensityLoc: WebGLUniformLocation | null = null;
  private uDotSizeLoc: WebGLUniformLocation | null = null;
  private uJitterLoc: WebGLUniformLocation | null = null;
  private uInvertLoc: WebGLUniformLocation | null = null;
  private uDotColorLoc: WebGLUniformLocation | null = null;
  private uBackgroundColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, STIPPLING_VS, STIPPLING_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uCellTextureLoc = gl.getUniformLocation(this.program, 'u_cellTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uGridSizeLoc = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLoc = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uDensityLoc = gl.getUniformLocation(this.program, 'u_density');
    this.uDotSizeLoc = gl.getUniformLocation(this.program, 'u_dotSize');
    this.uJitterLoc = gl.getUniformLocation(this.program, 'u_jitter');
    this.uInvertLoc = gl.getUniformLocation(this.program, 'u_invert');
    this.uDotColorLoc = gl.getUniformLocation(this.program, 'u_dotColor');
    this.uBackgroundColorLoc = gl.getUniformLocation(this.program, 'u_backgroundColor');
  }

  render(context: EffectRenderContext, params: StipplingParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, pool } = context;
    if (!this.program || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.program) return;

    // 1. Shared Cell Compute Pass
    const { target: cellTarget, gridX, gridY, cellPixels } = pixelSubsystemRenderer.computeCells(
      context,
      params.cellSize ?? 0.015
    );

    // 2. Stippling Render Pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cellTarget.texture);
    gl.uniform1i(this.uCellTextureLoc, 1);

    gl.uniform2f(this.uImageSizeLoc, width, height);
    gl.uniform2f(this.uGridSizeLoc, gridX, gridY);
    gl.uniform1f(this.uCellSizeLoc, cellPixels);
    gl.uniform1f(this.uDensityLoc, params.density ?? 1.0);
    gl.uniform1f(this.uDotSizeLoc, params.dotSize ?? 1.2);
    gl.uniform1f(this.uJitterLoc, params.jitter ?? 0.6);
    gl.uniform1i(this.uInvertLoc, params.invert ? 1 : 0);

    const [dotR, dotG, dotB] = hexToLinearRgb(params.dotColor || '#000000');
    gl.uniform3f(this.uDotColorLoc, dotR, dotG, dotB);

    const [bgR, bgG, bgB] = hexToLinearRgb(params.backgroundColor || '#ffffff');
    gl.uniform3f(this.uBackgroundColorLoc, bgR, bgG, bgB);

    drawFullscreenQuad(gl, quad);

    pool.release(cellTarget);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
    this.program = null;
    this.gl = null;
  }
}
