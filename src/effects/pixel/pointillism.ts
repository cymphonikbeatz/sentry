/**
 * Sentry Pointillism Effect (Phase 6)
 *
 * Simulates Neo-Impressionist paint dabs (Seurat/Signac style) using color-preserving
 * circular brush marks with organic spatial jitter and dab size variation.
 * Reuses the shared cell-sampling compute pass from PixelSubsystemRenderer.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { PointillismParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { pixelSubsystemRenderer, QUANTIZE_GLSL } from './pixelSubsystem';

const POINTILLISM_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const POINTILLISM_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform sampler2D u_cellTexture;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform float u_cellSize;
uniform float u_dotScale;
uniform float u_jitter;
uniform float u_density;
uniform vec3 u_canvasColor;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  vec2 cellIndex = floor(pixelCoord / u_cellSize);
  cellIndex = clamp(cellIndex, vec2(0.0), u_gridSize - 1.0);
  vec2 cellUV = (cellIndex + 0.5) / u_gridSize;

  vec4 cellData = texture(u_cellTexture, cellUV);
  vec3 cellColor = cellData.rgb;

  // Local UV in cell [0..1]
  vec2 localUV = fract(pixelCoord / u_cellSize);

  // Deterministic organic jitter and size variation per cell dab
  vec2 dabJitter = (hash22(cellIndex * 31.415) - 0.5) * u_jitter * 0.4;
  vec2 dabCenter = vec2(0.5) + dabJitter;

  float sizeMod = 0.85 + 0.3 * hash21(cellIndex * 17.29);
  float radius = 0.5 * u_dotScale * sizeMod;

  float dist = length(localUV - dabCenter);
  float aa = fwidth(dist) * 1.5;
  float dabMask = smoothstep(radius + aa, radius - aa, dist);

  // Subtle tonal micro-vibrancy (Impressionist optical mixing)
  float toneJitter = 0.95 + 0.1 * hash21(cellIndex * 43.11);
  vec3 dabColor = clamp(cellColor * toneJitter, 0.0, 1.0);

  // Blend dab over primed canvas
  vec3 finalColor = mix(u_canvasColor, dabColor, dabMask);

  fragColor = vec4(finalColor, 1.0);
}
`;

export class PointillismEffect implements EffectDefinition<PointillismParams> {
  readonly id = 'pointillism' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Pointillism';
  readonly description = 'Impressionist color paint dabs with organic stroke jitter and primed canvas ground';
  readonly defaultParams: PointillismParams = {
    kind: 'pointillism',
    cellSize: 0.016,
    dotScale: 1.2,
    jitter: 0.5,
    canvasColor: '#f8f5ee',
    density: 1.0,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Dab Spacing',
      min: 0.005,
      max: 0.05,
      step: 0.001,
      default: 0.016,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'dotScale',
      label: 'Dab Size',
      min: 0.5,
      max: 2.5,
      step: 0.1,
      default: 1.2,
    },
    {
      type: 'slider',
      key: 'jitter',
      label: 'Stroke Jitter',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.5,
    },
    {
      type: 'color',
      key: 'canvasColor',
      label: 'Canvas Ground',
      default: '#f8f5ee',
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uCellTextureLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uGridSizeLoc: WebGLUniformLocation | null = null;
  private uCellSizeLoc: WebGLUniformLocation | null = null;
  private uDotScaleLoc: WebGLUniformLocation | null = null;
  private uJitterLoc: WebGLUniformLocation | null = null;
  private uCanvasColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, POINTILLISM_VS, POINTILLISM_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uCellTextureLoc = gl.getUniformLocation(this.program, 'u_cellTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uGridSizeLoc = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLoc = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uDotScaleLoc = gl.getUniformLocation(this.program, 'u_dotScale');
    this.uJitterLoc = gl.getUniformLocation(this.program, 'u_jitter');
    this.uCanvasColorLoc = gl.getUniformLocation(this.program, 'u_canvasColor');
  }

  render(context: EffectRenderContext, params: PointillismParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, pool } = context;
    if (!this.program || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.program) return;

    // 1. Shared Cell Compute Pass
    const { target: cellTarget, gridX, gridY, cellPixels } = pixelSubsystemRenderer.computeCells(
      context,
      params.cellSize ?? 0.016
    );

    // 2. Pointillism Render Pass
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
    gl.uniform1f(this.uDotScaleLoc, params.dotScale ?? 1.2);
    gl.uniform1f(this.uJitterLoc, params.jitter ?? 0.5);

    const [cR, cG, cB] = hexToLinearRgb(params.canvasColor || '#f8f5ee');
    gl.uniform3f(this.uCanvasColorLoc, cR, cG, cB);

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
