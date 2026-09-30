/**
 * Sentry Heatmap Effect (Phase 6)
 *
 * Maps perceptual luminance into dynamic false-color thermal vision ramps:
 * - Thermal Camera (Blue -> Cyan -> Green -> Yellow -> Red -> White)
 * - Iron / Inferno (Deep Violet -> Orange -> Yellow)
 * - Rainbow Spectrum
 * - Grayscale with range clipping
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { HeatmapParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { QUANTIZE_GLSL } from './pixelSubsystem';

const HEATMAP_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const HEATMAP_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform int u_scheme; // 0: Thermal, 1: Iron, 2: Rainbow, 3: Grayscale
uniform float u_rangeMin;
uniform float u_rangeMax;
uniform bool u_invert;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec3 sourceColor = texture(u_source, v_texCoord).rgb;
  float percLum = getPercLum(sourceColor);

  // Normalize between rangeMin and rangeMax
  float span = max(0.001, u_rangeMax - u_rangeMin);
  float normT = clamp((percLum - u_rangeMin) / span, 0.0, 1.0);

  if (u_invert) {
    normT = 1.0 - normT;
  }

  vec3 rampColor;
  if (u_scheme == 0) {
    rampColor = thermalRamp(normT);
  } else if (u_scheme == 1) {
    rampColor = ironRamp(normT);
  } else if (u_scheme == 2) {
    rampColor = rainbowRamp(normT);
  } else {
    rampColor = vec3(normT);
  }

  fragColor = vec4(rampColor, 1.0);
}
`;

export class HeatmapEffect implements EffectDefinition<HeatmapParams> {
  readonly id = 'heatmap' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Heatmap';
  readonly description = 'False-color thermal imaging and spectrum gradient mapping';
  readonly defaultParams: HeatmapParams = {
    kind: 'heatmap',
    scheme: 'thermal',
    rangeMin: 0.0,
    rangeMax: 1.0,
    invert: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'select',
      key: 'scheme',
      label: 'Color Palette',
      options: [
        { value: 'thermal', label: 'Thermal Camera (FLIR)' },
        { value: 'iron', label: 'Iron / Inferno' },
        { value: 'rainbow', label: 'Rainbow Spectrum' },
        { value: 'grayscale', label: 'Calibrated Grayscale' },
      ],
      default: 'thermal',
    },
    {
      type: 'slider',
      key: 'rangeMin',
      label: 'Min Luminance Threshold',
      min: 0.0,
      max: 0.5,
      step: 0.01,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'rangeMax',
      label: 'Max Luminance Threshold',
      min: 0.5,
      max: 1.0,
      step: 0.01,
      default: 1.0,
    },
    {
      type: 'toggle',
      key: 'invert',
      label: 'Invert Ramp',
      default: false,
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uSchemeLoc: WebGLUniformLocation | null = null;
  private uRangeMinLoc: WebGLUniformLocation | null = null;
  private uRangeMaxLoc: WebGLUniformLocation | null = null;
  private uInvertLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, HEATMAP_VS, HEATMAP_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uSchemeLoc = gl.getUniformLocation(this.program, 'u_scheme');
    this.uRangeMinLoc = gl.getUniformLocation(this.program, 'u_rangeMin');
    this.uRangeMaxLoc = gl.getUniformLocation(this.program, 'u_rangeMax');
    this.uInvertLoc = gl.getUniformLocation(this.program, 'u_invert');
  }

  render(context: EffectRenderContext, params: HeatmapParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program || this.gl !== gl) {
      this.init(gl);
    }
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    const schemeIdx =
      params.scheme === 'iron'
        ? 1
        : params.scheme === 'rainbow'
        ? 2
        : params.scheme === 'grayscale'
        ? 3
        : 0;

    gl.uniform1i(this.uSchemeLoc, schemeIdx);
    gl.uniform1f(this.uRangeMinLoc, params.rangeMin ?? 0.0);
    gl.uniform1f(this.uRangeMaxLoc, params.rangeMax ?? 1.0);
    gl.uniform1i(this.uInvertLoc, params.invert ? 1 : 0);

    drawFullscreenQuad(gl, quad);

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
