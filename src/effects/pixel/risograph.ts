/**
 * Sentry Risograph Effect (Phase 6)
 *
 * Simulates authentic Risograph stencil duplicator printing:
 * - Limited spot-color inks (2-tone or 3-tone)
 * - Registration misalignment (mechanical drum pass spatial offset)
 * - Tonal posterization
 * - Characteristic screen and paper fiber grain texture
 */

import { EffectDefinition, EffectCategory, ParamSchemaItem, EffectRenderContext } from '../registry';
import { RisographParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';
import { QUANTIZE_GLSL } from './pixelSubsystem';

const RISOGRAPH_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const RISOGRAPH_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform vec2 u_imageSize;
uniform vec3 u_inkColor1;
uniform vec3 u_inkColor2;
uniform vec3 u_paperColor;
uniform float u_registrationShift;
uniform float u_registrationAngle;
uniform float u_posterizeLevels;
uniform float u_grainIntensity;

out vec4 fragColor;

${QUANTIZE_GLSL}

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  float angleRad = radians(u_registrationAngle);
  vec2 shiftDir = vec2(cos(angleRad), sin(angleRad));
  vec2 normShift = (shiftDir * u_registrationShift) / u_imageSize;

  // Sample Ink Drum 1 (offset slightly in negative direction)
  vec2 uv1 = v_texCoord - normShift * 0.5;
  vec3 col1 = texture(u_source, uv1).rgb;
  float lum1 = getPercLum(col1);

  // Sample Ink Drum 2 (offset in positive direction to create registration error)
  vec2 uv2 = v_texCoord + normShift * 0.5;
  vec3 col2 = texture(u_source, uv2).rgb;
  float lum2 = getPercLum(col2);

  // Posterize ink density layers
  float ink1Density = 1.0 - posterizeScalar(lum1, u_posterizeLevels);
  float ink2Density = 1.0 - posterizeScalar(lum2, u_posterizeLevels);

  // Procedural riso drum micro-grain
  float grainNoise = (hash21(pixelCoord * 1.618) - 0.5) * u_grainIntensity * 0.4;
  ink1Density = clamp(ink1Density + grainNoise * ink1Density, 0.0, 1.0);
  ink2Density = clamp(ink2Density + grainNoise * ink2Density, 0.0, 1.0);

  // Subtractive ink layering on paper (simulates semi-translucent soy inks)
  vec3 canvas = u_paperColor;
  // Apply Ink 1
  canvas = mix(canvas, canvas * u_inkColor1, ink1Density);
  // Apply Ink 2
  canvas = mix(canvas, canvas * u_inkColor2, ink2Density);

  fragColor = vec4(clamp(canvas, 0.0, 1.0), 1.0);
}
`;

export class RisographEffect implements EffectDefinition<RisographParams> {
  readonly id = 'risograph' as const;
  readonly category: EffectCategory = 'PIXEL';
  readonly label = 'Risograph';
  readonly description = 'Two-tone duplicator print with mechanical registration shift and paper grain';
  readonly defaultParams: RisographParams = {
    kind: 'risograph',
    inkColor1: '#ff385c', // Fluorescent Pink / Crimson
    inkColor2: '#0072ce', // Cornflower Blue
    paperColor: '#fbf9f5', // Warm newsprint
    registrationShift: 3.0,
    registrationAngle: 45,
    posterizeLevels: 3,
    grainIntensity: 0.35,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'color',
      key: 'inkColor1',
      label: 'Primary Ink',
      default: '#ff385c',
    },
    {
      type: 'color',
      key: 'inkColor2',
      label: 'Secondary Ink',
      default: '#0072ce',
    },
    {
      type: 'color',
      key: 'paperColor',
      label: 'Paper Tone',
      default: '#fbf9f5',
    },
    {
      type: 'slider',
      key: 'registrationShift',
      label: 'Registration Misalignment (px)',
      min: 0.0,
      max: 15.0,
      step: 0.5,
      default: 3.0,
    },
    {
      type: 'slider',
      key: 'registrationAngle',
      label: 'Misalignment Angle',
      min: 0,
      max: 360,
      step: 5,
      default: 45,
      unit: '°',
    },
    {
      type: 'slider',
      key: 'posterizeLevels',
      label: 'Ink Tonal Steps',
      min: 2,
      max: 6,
      step: 1,
      default: 3,
    },
    {
      type: 'slider',
      key: 'grainIntensity',
      label: 'Paper Grain Texture',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.35,
    },
  ];

  private program: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  private uSourceLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uInkColor1Loc: WebGLUniformLocation | null = null;
  private uInkColor2Loc: WebGLUniformLocation | null = null;
  private uPaperColorLoc: WebGLUniformLocation | null = null;
  private uRegistrationShiftLoc: WebGLUniformLocation | null = null;
  private uRegistrationAngleLoc: WebGLUniformLocation | null = null;
  private uPosterizeLevelsLoc: WebGLUniformLocation | null = null;
  private uGrainIntensityLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.program) return;
    this.dispose();
    this.gl = gl;

    this.program = createProgram(gl, RISOGRAPH_VS, RISOGRAPH_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uInkColor1Loc = gl.getUniformLocation(this.program, 'u_inkColor1');
    this.uInkColor2Loc = gl.getUniformLocation(this.program, 'u_inkColor2');
    this.uPaperColorLoc = gl.getUniformLocation(this.program, 'u_paperColor');
    this.uRegistrationShiftLoc = gl.getUniformLocation(this.program, 'u_registrationShift');
    this.uRegistrationAngleLoc = gl.getUniformLocation(this.program, 'u_registrationAngle');
    this.uPosterizeLevelsLoc = gl.getUniformLocation(this.program, 'u_posterizeLevels');
    this.uGrainIntensityLoc = gl.getUniformLocation(this.program, 'u_grainIntensity');
  }

  render(context: EffectRenderContext, params: RisographParams): void {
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

    gl.uniform2f(this.uImageSizeLoc, width, height);

    const [ink1R, ink1G, ink1B] = hexToLinearRgb(params.inkColor1 || '#ff385c');
    gl.uniform3f(this.uInkColor1Loc, ink1R, ink1G, ink1B);

    const [ink2R, ink2G, ink2B] = hexToLinearRgb(params.inkColor2 || '#0072ce');
    gl.uniform3f(this.uInkColor2Loc, ink2R, ink2G, ink2B);

    const [paperR, paperG, paperB] = hexToLinearRgb(params.paperColor || '#fbf9f5');
    gl.uniform3f(this.uPaperColorLoc, paperR, paperG, paperB);

    gl.uniform1f(this.uRegistrationShiftLoc, params.registrationShift ?? 3.0);
    gl.uniform1f(this.uRegistrationAngleLoc, params.registrationAngle ?? 45);
    gl.uniform1f(this.uPosterizeLevelsLoc, params.posterizeLevels ?? 3);
    gl.uniform1f(this.uGrainIntensityLoc, params.grainIntensity ?? 0.35);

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
