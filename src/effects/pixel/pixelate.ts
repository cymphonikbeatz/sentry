/**
 * Sentry Pixelate Effect (Phase 6)
 *
 * Divides the image into a uniform grid of NxN cells and fills each cell
 * with its true average linear-light color.
 * Reuses the shared cell-sampling compute pass from PixelSubsystemRenderer.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { PixelateParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { pixelSubsystemRenderer } from './pixelSubsystem';

const PIXELATE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const PIXELATE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_cellTexture;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform float u_cellSize;

out vec4 fragColor;

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  vec2 cellIndex = floor(pixelCoord / u_cellSize);
  cellIndex = clamp(cellIndex, vec2(0.0), u_gridSize - 1.0);
  vec2 cellUV = (cellIndex + 0.5) / u_gridSize;

  vec3 cellColor = texture(u_cellTexture, cellUV).rgb;
  fragColor = vec4(cellColor, 1.0);
}
`;

export class PixelateEffect implements EffectDefinition<PixelateParams> {
  readonly id = 'pixelate' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Pixelate';
  readonly description = 'Subdivides image into discrete grid blocks filled with true cell average color';
  readonly defaultParams: PixelateParams = {
    kind: 'pixelate',
    cellSize: 0.015,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Block Size',
      min: 0.004,
      max: 0.08,
      step: 0.001,
      default: 0.015,
      isSpatial: true,
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uCellTextureLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uGridSizeLoc: WebGLUniformLocation | null = null;
  private uCellSizeLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, PIXELATE_VS, PIXELATE_FS);
    this.uCellTextureLoc = gl.getUniformLocation(this.program, 'u_cellTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uGridSizeLoc = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLoc = gl.getUniformLocation(this.program, 'u_cellSize');
  }

  render(context: EffectRenderContext, params: PixelateParams): void {
    const { gl, quad, targetFramebuffer, width, height, pool } = context;
    if (!this.program || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.program) return;

    // 1. Shared Cell Compute Pass
    const { target: cellTarget, gridX, gridY, cellPixels } = pixelSubsystemRenderer.computeCells(
      context,
      params.cellSize ?? 0.015
    );

    // 2. Pixelate Render Pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cellTarget.texture);
    gl.uniform1i(this.uCellTextureLoc, 0);

    gl.uniform2f(this.uImageSizeLoc, width, height);
    gl.uniform2f(this.uGridSizeLoc, gridX, gridY);
    gl.uniform1f(this.uCellSizeLoc, cellPixels);

    drawFullscreenQuad(gl, quad);

    pool.release(cellTarget);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
    this.program = null;
    this.gl = null;
  }
}
