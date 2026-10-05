/**
 * Sentry Halftone Effect (Phase 6)
 *
 * Implements classic newsprint halftone rendering with configurable screen patterns:
 * - Classic circular dots with variable radius
 * - Engraving lines with variable stroke width
 * - Cross-hatch screens with intersecting perpendicular lines
 * Modulated by cell luminance, rotational angle parameter, and optional CMYK multi-angle mode.
 *
 * Color Space & Photometry:
 * - Cell downsampling: True linear-light 3x3 box average via QUANTIZE_GLSL
 * - Dot ink coverage: Linear luminance (1.0 - linearLum) to conserve mean luminance across halftone screens
 * - CMYK mode: Per-channel subtractive ink absorption over paper ground (C:15°, M:75°, Y:0°, K:45°)
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { HalftoneParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { pixelSubsystemRenderer, QUANTIZE_GLSL } from './pixelSubsystem';

const HALFTONE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const HALFTONE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform sampler2D u_cellTexture;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform float u_cellSize;
uniform float u_angle;
uniform int u_shape; // 0: dot, 1: line, 2: cross
uniform bool u_preserveColors;
uniform bool u_cmykMode;
uniform vec3 u_dotColor;
uniform vec3 u_backgroundColor;

out vec4 fragColor;

${QUANTIZE_GLSL}

// Helper to compute rotated halftone screen mask (dot, line, or cross)
float getHalftoneMask(vec2 pixelCoord, float angleRad, float cellPx, float coverage, int shape) {
  mat2 rot = mat2(cos(angleRad), -sin(angleRad), sin(angleRad), cos(angleRad));
  vec2 rotCoord = rot * pixelCoord;
  vec2 local = fract(rotCoord / cellPx) - 0.5;
  float cov = clamp(coverage, 0.0, 1.0);

  if (shape == 1) {
    // Engraving Line Halftone: 1D parallel lines along rotated grid
    float dist = abs(local.y);
    float targetHalfWidth = cov * 0.5;
    float aa = fwidth(dist) * 1.5;
    return smoothstep(targetHalfWidth + aa, targetHalfWidth - aa, dist);
  } else if (shape == 2) {
    // Cross Hatch Halftone: intersecting orthogonal grid lines
    float distX = abs(local.x);
    float distY = abs(local.y);
    float targetHalfWidth = (1.0 - sqrt(max(0.0, 1.0 - cov))) * 0.5;
    float dist = min(distX, distY);
    float aa = fwidth(dist) * 1.5;
    return smoothstep(targetHalfWidth + aa, targetHalfWidth - aa, dist);
  } else {
    // Classic Circular Halftone Dot
    float dist = length(local);
    float maxRadius = 0.7071; // sqrt(0.5) to bridge corners at 100% ink coverage
    float targetRadius = sqrt(cov) * maxRadius;
    float aa = fwidth(dist) * 1.5;
    return smoothstep(targetRadius + aa, targetRadius - aa, dist);
  }
}

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  float angleRad = radians(u_angle);

  // Sample cell average data
  vec2 cellIndex = floor(pixelCoord / u_cellSize);
  cellIndex = clamp(cellIndex, vec2(0.0), u_gridSize - 1.0);
  vec2 cellUV = (cellIndex + 0.5) / u_gridSize;
  vec4 cellData = texture(u_cellTexture, cellUV);
  vec3 cellColor = cellData.rgb;
  float linearLum = getLinearLum(cellColor);

  if (u_cmykMode) {
    // CMYK Screen Angles: C=15°, M=75°, Y=0°, K=45°
    vec3 cmy = clamp(vec3(1.0) - cellColor, 0.0, 1.0);
    float k = min(cmy.r, min(cmy.g, cmy.b));
    vec3 cmyAdjusted = (cmy - k) / max(0.001, 1.0 - k);

    float maskC = getHalftoneMask(pixelCoord, radians(15.0 + u_angle), u_cellSize, cmyAdjusted.r, u_shape);
    float maskM = getHalftoneMask(pixelCoord, radians(75.0 + u_angle), u_cellSize, cmyAdjusted.g, u_shape);
    float maskY = getHalftoneMask(pixelCoord, radians(0.0 + u_angle), u_cellSize, cmyAdjusted.b, u_shape);
    float maskK = getHalftoneMask(pixelCoord, radians(45.0 + u_angle), u_cellSize, k, u_shape);

    // Subtractive ink blend onto white/paper background
    vec3 inkColor = vec3(1.0);
    inkColor *= mix(vec3(1.0), vec3(0.0, 0.8, 1.0), maskC); // Cyan
    inkColor *= mix(vec3(1.0), vec3(1.0, 0.0, 0.6), maskM); // Magenta
    inkColor *= mix(vec3(1.0), vec3(1.0, 0.9, 0.0), maskY); // Yellow
    inkColor *= mix(vec3(1.0), vec3(0.02, 0.02, 0.02), maskK); // Key/Black

    fragColor = vec4(inkColor, 1.0);
    return;
  }

  // Standard Monochrome or Color-Preserving Halftone
  // In standard print: darker areas have larger dots/thicker lines (ink coverage = 1.0 - linearLum)
  float inkCoverage = 1.0 - linearLum;
  float screenMask = getHalftoneMask(pixelCoord, angleRad, u_cellSize, inkCoverage, u_shape);

  vec3 fg = u_preserveColors ? cellColor : u_dotColor;
  vec3 finalColor = mix(u_backgroundColor, fg, screenMask);

  fragColor = vec4(finalColor, 1.0);
}
`;

export class HalftoneEffect implements EffectDefinition<HalftoneParams> {
  readonly id = 'halftone' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Halftone';
  readonly description = 'Classic newsprint halftone dots, lines, and crosses with configurable screen angle and CMYK mode';
  readonly defaultParams: HalftoneParams = {
    kind: 'halftone',
    shape: 'dot',
    cellSize: 0.015,
    angle: 45,
    dotColor: '#000000',
    backgroundColor: '#ffffff',
    preserveColors: false,
    cmykMode: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'select',
      key: 'shape',
      label: 'Screen Pattern',
      options: [
        { value: 'dot', label: 'Classic Dot' },
        { value: 'line', label: 'Engraving Line' },
        { value: 'cross', label: 'Cross Hatch' },
      ],
      default: 'dot',
    },
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
      min: 0.005,
      max: 0.06,
      step: 0.001,
      default: 0.015,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'angle',
      label: 'Screen Angle',
      min: 0,
      max: 90,
      step: 1,
      default: 45,
      unit: '°',
    },
    {
      type: 'toggle',
      key: 'preserveColors',
      label: 'Preserve Colors',
      default: false,
    },
    {
      type: 'toggle',
      key: 'cmykMode',
      label: 'CMYK Multi-Angle Mode',
      default: false,
    },
    {
      type: 'color',
      key: 'dotColor',
      label: 'Dot Color',
      default: '#000000',
    },
    {
      type: 'color',
      key: 'backgroundColor',
      label: 'Paper Background',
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
  private uAngleLoc: WebGLUniformLocation | null = null;
  private uShapeLoc: WebGLUniformLocation | null = null;
  private uPreserveColorsLoc: WebGLUniformLocation | null = null;
  private uCmykModeLoc: WebGLUniformLocation | null = null;
  private uDotColorLoc: WebGLUniformLocation | null = null;
  private uBackgroundColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, HALFTONE_VS, HALFTONE_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uCellTextureLoc = gl.getUniformLocation(this.program, 'u_cellTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uGridSizeLoc = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLoc = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uAngleLoc = gl.getUniformLocation(this.program, 'u_angle');
    this.uShapeLoc = gl.getUniformLocation(this.program, 'u_shape');
    this.uPreserveColorsLoc = gl.getUniformLocation(this.program, 'u_preserveColors');
    this.uCmykModeLoc = gl.getUniformLocation(this.program, 'u_cmykMode');
    this.uDotColorLoc = gl.getUniformLocation(this.program, 'u_dotColor');
    this.uBackgroundColorLoc = gl.getUniformLocation(this.program, 'u_backgroundColor');
  }

  render(context: EffectRenderContext, params: HalftoneParams): void {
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

    // 2. Halftone Render Pass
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
    gl.uniform1f(this.uAngleLoc, params.angle ?? 45);

    const shapeInt = params.shape === 'line' ? 1 : params.shape === 'cross' ? 2 : 0;
    gl.uniform1i(this.uShapeLoc, shapeInt);

    gl.uniform1i(this.uPreserveColorsLoc, params.preserveColors ? 1 : 0);
    gl.uniform1i(this.uCmykModeLoc, params.cmykMode ? 1 : 0);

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
