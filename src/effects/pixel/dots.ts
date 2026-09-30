/**
 * Sentry Dots Effect (Phase 6)
 *
 * Implements fixed-radius grid dots with variable OPACITY modulated by cell luminance.
 * Visually and algorithmically distinct from Halftone (where dot radius changes, not opacity).
 * Reuses the shared cell-sampling compute pass from PixelSubsystemRenderer.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { DotsParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { pixelSubsystemRenderer, QUANTIZE_GLSL } from './pixelSubsystem';

const DOTS_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DOTS_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform sampler2D u_cellTexture;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform float u_cellSize;
uniform float u_radius;
uniform bool u_preserveColors;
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
  vec3 cellColor = cellData.rgb;
  float percLum = cellData.a;

  // Local cell coordinate [-0.5 .. 0.5]
  vec2 local = fract(pixelCoord / u_cellSize) - 0.5;
  float dist = length(local);

  // Fixed radius controlled by u_radius parameter
  float targetRadius = u_radius * 0.5;
  float aa = fwidth(dist) * 1.5;
  float circleMask = smoothstep(targetRadius + aa, targetRadius - aa, dist);

  // Variable opacity modulated by perceptual luminance
  float opacity = u_invert ? (1.0 - percLum) : percLum;
  float dotAlpha = circleMask * opacity;

  vec3 fg = u_preserveColors ? cellColor : u_dotColor;
  vec3 finalColor = mix(u_backgroundColor, fg, dotAlpha);

  fragColor = vec4(finalColor, 1.0);
}
`;

export class DotsEffect implements EffectDefinition<DotsParams> {
  readonly id = 'dots' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Dots';
  readonly description = 'Uniform grid of fixed-radius dots with brightness modulated by dot opacity';
  readonly defaultParams: DotsParams = {
    kind: 'dots',
    cellSize: 0.015,
    radius: 0.75,
    dotColor: '#ffffff',
    backgroundColor: '#0b1017',
    preserveColors: false,
    invert: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Grid Cell Size',
      min: 0.005,
      max: 0.06,
      step: 0.001,
      default: 0.015,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'radius',
      label: 'Dot Radius',
      min: 0.1,
      max: 1.0,
      step: 0.05,
      default: 0.75,
    },
    {
      type: 'toggle',
      key: 'preserveColors',
      label: 'Preserve Colors',
      default: false,
    },
    {
      type: 'toggle',
      key: 'invert',
      label: 'Invert Brightness',
      default: false,
    },
    {
      type: 'color',
      key: 'dotColor',
      label: 'Dot Color',
      default: '#ffffff',
    },
    {
      type: 'color',
      key: 'backgroundColor',
      label: 'Background Color',
      default: '#0b1017',
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uCellTextureLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uGridSizeLoc: WebGLUniformLocation | null = null;
  private uCellSizeLoc: WebGLUniformLocation | null = null;
  private uRadiusLoc: WebGLUniformLocation | null = null;
  private uPreserveColorsLoc: WebGLUniformLocation | null = null;
  private uInvertLoc: WebGLUniformLocation | null = null;
  private uDotColorLoc: WebGLUniformLocation | null = null;
  private uBackgroundColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, DOTS_VS, DOTS_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uCellTextureLoc = gl.getUniformLocation(this.program, 'u_cellTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uGridSizeLoc = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLoc = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uRadiusLoc = gl.getUniformLocation(this.program, 'u_radius');
    this.uPreserveColorsLoc = gl.getUniformLocation(this.program, 'u_preserveColors');
    this.uInvertLoc = gl.getUniformLocation(this.program, 'u_invert');
    this.uDotColorLoc = gl.getUniformLocation(this.program, 'u_dotColor');
    this.uBackgroundColorLoc = gl.getUniformLocation(this.program, 'u_backgroundColor');
  }

  render(context: EffectRenderContext, params: DotsParams): void {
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

    // 2. Dots Render Pass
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
    gl.uniform1f(this.uRadiusLoc, params.radius ?? 0.75);
    gl.uniform1i(this.uPreserveColorsLoc, params.preserveColors ? 1 : 0);
    gl.uniform1i(this.uInvertLoc, params.invert ? 1 : 0);

    const [dotR, dotG, dotB] = hexToLinearRgb(params.dotColor || '#ffffff');
    gl.uniform3f(this.uDotColorLoc, dotR, dotG, dotB);

    const [bgR, bgG, bgB] = hexToLinearRgb(params.backgroundColor || '#0b1017');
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
