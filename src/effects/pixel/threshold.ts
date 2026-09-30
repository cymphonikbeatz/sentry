/**
 * Sentry Threshold Effect (Phase 6)
 *
 * Implements high-contrast binary splitting at a precise luminance threshold cutoff.
 * Evaluates perceptual luminance (percLum) to align with human eye sensitivity.
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { ThresholdParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { QUANTIZE_GLSL } from './pixelSubsystem';

const THRESHOLD_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const THRESHOLD_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform float u_threshold;
uniform bool u_invert;
uniform vec3 u_color;
uniform vec3 u_backgroundColor;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec3 sourceColor = texture(u_source, v_texCoord).rgb;
  float percLum = getPercLum(sourceColor);

  bool isHigh = u_invert ? (percLum < u_threshold) : (percLum >= u_threshold);
  vec3 finalColor = isHigh ? u_color : u_backgroundColor;

  fragColor = vec4(finalColor, 1.0);
}
`;

export class ThresholdEffect implements EffectDefinition<ThresholdParams> {
  readonly id = 'threshold' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Threshold';
  readonly description = 'High-contrast binary image splitting at a calibrated luminance threshold';
  readonly defaultParams: ThresholdParams = {
    kind: 'threshold',
    threshold: 0.5,
    color: '#ffffff',
    backgroundColor: '#000000',
    invert: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'threshold',
      label: 'Threshold Cutoff',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
    {
      type: 'toggle',
      key: 'invert',
      label: 'Invert Cutoff',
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
  private uThresholdLoc: WebGLUniformLocation | null = null;
  private uInvertLoc: WebGLUniformLocation | null = null;
  private uColorLoc: WebGLUniformLocation | null = null;
  private uBackgroundColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, THRESHOLD_VS, THRESHOLD_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uThresholdLoc = gl.getUniformLocation(this.program, 'u_threshold');
    this.uInvertLoc = gl.getUniformLocation(this.program, 'u_invert');
    this.uColorLoc = gl.getUniformLocation(this.program, 'u_color');
    this.uBackgroundColorLoc = gl.getUniformLocation(this.program, 'u_backgroundColor');
  }

  render(context: EffectRenderContext, params: ThresholdParams): void {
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

    gl.uniform1f(this.uThresholdLoc, params.threshold ?? 0.5);
    gl.uniform1i(this.uInvertLoc, params.invert ? 1 : 0);

    const [fgR, fgG, fgB] = hexToLinearRgb(params.color || '#ffffff');
    gl.uniform3f(this.uColorLoc, fgR, fgG, fgB);

    const [bgR, bgG, bgB] = hexToLinearRgb(params.backgroundColor || '#000000');
    gl.uniform3f(this.uBackgroundColorLoc, bgR, bgG, bgB);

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
