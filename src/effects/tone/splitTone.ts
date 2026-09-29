/**
 * Sentry Split Tone Effect (Category: TONE)
 *
 * Implements dusk-glow split toning with shadows/highlights tinting and lifted fades.
 * Deliberately computed in sRGB-encoded space for visual parity with the prototype spec.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { SplitToneParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const SPLIT_TONE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const SPLIT_TONE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform vec3 u_shadowColor;     // sRGB [0..1]
uniform vec3 u_highlightColor;  // sRGB [0..1]
uniform float u_shadowStrength;
uniform float u_highlightStrength;
uniform float u_fade;

out vec4 fragColor;

// Exact sRGB <-> Linear Transfer Functions
float srgbToLinearCh(float c) {
  return (c <= 0.04045) ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}
vec3 srgbToLinear(vec3 c) {
  return vec3(srgbToLinearCh(c.r), srgbToLinearCh(c.g), srgbToLinearCh(c.b));
}

float linearToSrgbCh(float c) {
  return (c <= 0.0031308) ? c * 12.92 : 1.055 * pow(max(0.0, c), 1.0 / 2.4) - 0.055;
}
vec3 linearToSrgb(vec3 c) {
  return vec3(linearToSrgbCh(c.r), linearToSrgbCh(c.g), linearToSrgbCh(c.b));
}

void main() {
  vec4 srcLinear = texture(u_source, v_texCoord);

  // Deliberately computed in sRGB-encoded space for parity with the prototype
  vec3 c = linearToSrgb(srcLinear.rgb);

  // Prototype perceptual luminance formula
  float lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;

  // Split-tone coloring: highlights tint brights, shadows tint darks
  c += (u_highlightColor - 0.5) * u_highlightStrength * lum +
       (u_shadowColor - 0.5) * u_shadowStrength * (1.0 - lum);

  // Black level fade & dusk lift tint rgb(48, 42, 54)
  vec3 liftColor = vec3(48.0, 42.0, 54.0) / 255.0;
  c = c * (1.0 - u_fade * 0.35) + u_fade * liftColor;

  c = clamp(c, 0.0, 1.0);

  // Convert back to linear light for the accumulation pipeline
  fragColor = vec4(srgbToLinear(c), srcLinear.a);
}
`;

function hexToSrgbNormalized(hex: string): [number, number, number] {
  const clean = (hex || '#000000').replace('#', '');
  const r = (parseInt(clean.slice(0, 2), 16) || 0) / 255.0;
  const g = (parseInt(clean.slice(2, 4), 16) || 0) / 255.0;
  const b = (parseInt(clean.slice(4, 6), 16) || 0) / 255.0;
  return [r, g, b];
}

export class SplitToneEffect implements EffectDefinition<SplitToneParams> {
  readonly id = 'split_tone';
  readonly category = 'TONE' as const;
  readonly label = 'Split Tone';
  readonly description = 'Dusk-glow highlights & shadows split toning with black lift';

  readonly defaultParams: SplitToneParams = {
    kind: 'split_tone',
    shadowColor: '#1c3a5e',
    highlightColor: '#ff7a3d',
    shadowStrength: 0.42,
    highlightStrength: 0.48,
    fade: 0.18,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'color',
      key: 'shadowColor',
      label: 'Shadow Color',
      default: '#1c3a5e',
    },
    {
      type: 'slider',
      key: 'shadowStrength',
      label: 'Shadow Strength',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.42,
    },
    {
      type: 'color',
      key: 'highlightColor',
      label: 'Highlight Color',
      default: '#ff7a3d',
    },
    {
      type: 'slider',
      key: 'highlightStrength',
      label: 'Highlight Strength',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.48,
    },
    {
      type: 'slider',
      key: 'fade',
      label: 'Fade (Dusk Lift)',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.18,
    },
  ];

  private program: WebGLProgram | null = null;
  private uShadowColorLoc: WebGLUniformLocation | null = null;
  private uHighlightColorLoc: WebGLUniformLocation | null = null;
  private uShadowStrengthLoc: WebGLUniformLocation | null = null;
  private uHighlightStrengthLoc: WebGLUniformLocation | null = null;
  private uFadeLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, SPLIT_TONE_VS, SPLIT_TONE_FS);
    this.uShadowColorLoc = gl.getUniformLocation(this.program, 'u_shadowColor');
    this.uHighlightColorLoc = gl.getUniformLocation(this.program, 'u_highlightColor');
    this.uShadowStrengthLoc = gl.getUniformLocation(this.program, 'u_shadowStrength');
    this.uHighlightStrengthLoc = gl.getUniformLocation(this.program, 'u_highlightStrength');
    this.uFadeLoc = gl.getUniformLocation(this.program, 'u_fade');
  }

  render(context: EffectRenderContext, params: SplitToneParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    const [sr, sg, sb] = hexToSrgbNormalized(params.shadowColor);
    const [hr, hg, hb] = hexToSrgbNormalized(params.highlightColor);

    if (this.uShadowColorLoc) gl.uniform3f(this.uShadowColorLoc, sr, sg, sb);
    if (this.uHighlightColorLoc) gl.uniform3f(this.uHighlightColorLoc, hr, hg, hb);
    if (this.uShadowStrengthLoc) gl.uniform1f(this.uShadowStrengthLoc, params.shadowStrength);
    if (this.uHighlightStrengthLoc) gl.uniform1f(this.uHighlightStrengthLoc, params.highlightStrength);
    if (this.uFadeLoc) gl.uniform1f(this.uFadeLoc, params.fade);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
