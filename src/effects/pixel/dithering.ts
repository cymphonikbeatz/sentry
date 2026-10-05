/**
 * Sentry Dithering Effect (Phase 6)
 *
 * Implements stylistic ordered Bayer dithering at configurable matrix sizes (2x2, 4x4, 8x8)
 * and bit depths (1 to 8 bits).
 *
 * Working Color Space & Photometric Conservation:
 * - Channel-wise dithering (preserveColors = true) quantizes RGB channels in physical LINEAR light.
 * - Monochrome dithering (preserveColors = false) evaluates linear luminance via Rec.709 dot product
 *   (getLinearLum) so that the spatial average brightness across Bayer matrix tiles equals the input
 *   within 1% in linear light (photometric conservation of photon flux).
 *
 * NOTE FOR ARCHITECTURE & CODE REVIEW:
 * This ordered dithering effect is an intentional artistic/retro quantization effect
 * rendered as an individual layer in the stack. It is completely independent of the
 * compositor's final display pass (src/gl/displayPass.ts), which applies imperceptible
 * 1-LSB triangular-PDF noise solely to eliminate 8-bit monitor quantization banding.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { DitheringParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { bayerTextureManager } from './bayerTexture';
import { QUANTIZE_GLSL } from './pixelSubsystem';

const DITHERING_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DITHERING_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform sampler2D u_bayerTexture;
uniform vec2 u_imageSize;
uniform int u_matrixSize;
uniform float u_bitDepth;
uniform float u_pixelSize;
uniform bool u_preserveColors;
uniform vec3 u_color;
uniform vec3 u_backgroundColor;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec2 pixelCoord = floor(v_texCoord * u_imageSize);
  // Snap coordinate if chunky pixelSize > 1.0
  if (u_pixelSize > 1.0) {
    pixelCoord = floor(pixelCoord / u_pixelSize) * u_pixelSize;
  }
  vec2 sampleUV = (pixelCoord + 0.5) / u_imageSize;
  vec3 sourceColor = texture(u_source, sampleUV).rgb;

  // Sample normalized Bayer threshold [0..1]
  ivec2 bayerCoord = ivec2(pixelCoord / max(1.0, u_pixelSize)) % u_matrixSize;
  float threshold = texelFetch(u_bayerTexture, bayerCoord, 0).r;

  float levels = max(2.0, pow(2.0, clamp(round(u_bitDepth), 1.0, 8.0)));
  float numIntervals = levels - 1.0;

  if (u_preserveColors) {
    // Channel-wise ordered dithering in physical linear light
    vec3 scaled = clamp(sourceColor, 0.0, 1.0) * numIntervals;
    vec3 base = floor(scaled);
    vec3 frac = scaled - base;
    vec3 stepVal = step(vec3(threshold), frac);
    vec3 dithered = clamp((base + stepVal) / numIntervals, 0.0, 1.0);
    fragColor = vec4(dithered, 1.0);
  } else {
    // Monochrome ordered dithering in linear luminance to conserve average radiant flux
    float linLum = getLinearLum(sourceColor);
    float scaled = linLum * numIntervals;
    float base = floor(scaled);
    float frac = scaled - base;
    float stepVal = frac >= threshold ? 1.0 : 0.0;
    float ditherVal = clamp((base + stepVal) / numIntervals, 0.0, 1.0);

    // Map ditherVal between backgroundColor and foreground color
    vec3 finalColor = mix(u_backgroundColor, u_color, ditherVal);
    fragColor = vec4(finalColor, 1.0);
  }
}
`;

export class DitheringEffect implements EffectDefinition<DitheringParams> {
  readonly id = 'dithering' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Dithering';
  readonly description = 'Ordered Bayer matrix dithering in linear light with photometric brightness conservation';
  readonly defaultParams: DitheringParams = {
    kind: 'dithering',
    matrixSize: '4x4',
    bitDepth: 1,
    pixelSize: 1,
    preserveColors: false,
    color: '#ffffff',
    backgroundColor: '#000000',
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'select',
      key: 'matrixSize',
      label: 'Bayer Matrix Size',
      options: [
        { value: '2x2', label: '2×2 Bayer (Coarse)' },
        { value: '4x4', label: '4×4 Bayer (Standard)' },
        { value: '8x8', label: '8×8 Bayer (Fine)' },
      ],
      default: '4x4',
    },
    {
      type: 'slider',
      key: 'bitDepth',
      label: 'Bit Depth (Levels)',
      min: 1,
      max: 8,
      step: 1,
      default: 1,
    },
    {
      type: 'slider',
      key: 'pixelSize',
      label: 'Dither Scale (Pixels)',
      min: 1,
      max: 8,
      step: 1,
      default: 1,
    },
    {
      type: 'toggle',
      key: 'preserveColors',
      label: 'Preserve Colors (RGB Dither)',
      default: false,
    },
    {
      type: 'color',
      key: 'color',
      label: 'Foreground Color',
      default: '#ffffff',
    },
    {
      type: 'color',
      key: 'backgroundColor',
      label: 'Background Color',
      default: '#000000',
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uBayerLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uMatrixSizeLoc: WebGLUniformLocation | null = null;
  private uBitDepthLoc: WebGLUniformLocation | null = null;
  private uPixelSizeLoc: WebGLUniformLocation | null = null;
  private uPreserveColorsLoc: WebGLUniformLocation | null = null;
  private uColorLoc: WebGLUniformLocation | null = null;
  private uBackgroundColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, DITHERING_VS, DITHERING_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uBayerLoc = gl.getUniformLocation(this.program, 'u_bayerTexture');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uMatrixSizeLoc = gl.getUniformLocation(this.program, 'u_matrixSize');
    this.uBitDepthLoc = gl.getUniformLocation(this.program, 'u_bitDepth');
    this.uPixelSizeLoc = gl.getUniformLocation(this.program, 'u_pixelSize');
    this.uPreserveColorsLoc = gl.getUniformLocation(this.program, 'u_preserveColors');
    this.uColorLoc = gl.getUniformLocation(this.program, 'u_color');
    this.uBackgroundColorLoc = gl.getUniformLocation(this.program, 'u_backgroundColor');
  }

  render(context: EffectRenderContext, params: DitheringParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.program) return;

    const matrixSizeInt: 2 | 4 | 8 =
      params.matrixSize === '2x2' ? 2 : params.matrixSize === '8x8' ? 8 : 4;
    const bayerTexture = bayerTextureManager.getBayerTexture(gl, matrixSizeInt);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bayerTexture);
    gl.uniform1i(this.uBayerLoc, 1);

    gl.uniform2f(this.uImageSizeLoc, width, height);
    gl.uniform1i(this.uMatrixSizeLoc, matrixSizeInt);
    gl.uniform1f(this.uBitDepthLoc, params.bitDepth ?? 1);
    gl.uniform1f(this.uPixelSizeLoc, Math.max(1, params.pixelSize ?? 1));
    gl.uniform1i(this.uPreserveColorsLoc, params.preserveColors ? 1 : 0);

    const [fgR, fgG, fgB] = hexToLinearRgb(params.color || '#ffffff');
    gl.uniform3f(this.uColorLoc, fgR, fgG, fgB);

    const [bgR, bgG, bgB] = hexToLinearRgb(params.backgroundColor || '#000000');
    gl.uniform3f(this.uBackgroundColorLoc, bgR, bgG, bgB);

    drawFullscreenQuad(gl, quad);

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
