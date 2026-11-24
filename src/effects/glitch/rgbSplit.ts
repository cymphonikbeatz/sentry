/**
 * Sentry RGB Split / Chromatic Aberration Effect (Category: GLITCH)
 *
 * Simulates optical lens chromatic dispersion and electronic channel misalignment
 * with directional and radial modes, normalized spatial offsets, and optional luma protection.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { RgbSplitParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const RGB_SPLIT_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const RGB_SPLIT_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_amount;
uniform float u_angle;
uniform int u_mode; // 0 = directional, 1 = radial
uniform float u_lumaProtection;
out vec4 fragColor;

void main() {
  vec2 offset;
  if (u_mode == 0) {
    // Directional dispersion along angle
    offset = vec2(cos(u_angle), sin(u_angle)) * u_amount;
  } else {
    // Radial dispersion outward from canvas center
    vec2 toCenter = v_texCoord - vec2(0.5);
    float dist = length(toCenter);
    offset = (dist > 0.0001) ? normalize(toCenter) * (dist * u_amount * 2.0) : vec2(0.0);
  }

  // Optional luma protection: reduce shift in pure darks/lights
  if (u_lumaProtection > 0.0) {
    vec4 base = texture(u_source, v_texCoord);
    float lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
    float edgeWeight = smoothstep(0.0, 0.25, lum) * (1.0 - smoothstep(0.75, 1.0, lum));
    offset *= mix(1.0, edgeWeight, u_lumaProtection);
  }

  vec2 redCoord = clamp(v_texCoord - offset, 0.0, 1.0);
  vec2 greenCoord = v_texCoord;
  vec2 blueCoord = clamp(v_texCoord + offset, 0.0, 1.0);

  float r = texture(u_source, redCoord).r;
  float g = texture(u_source, greenCoord).g;
  float b = texture(u_source, blueCoord).b;
  float a = texture(u_source, greenCoord).a;

  fragColor = vec4(r, g, b, a);
}
`;

export class RgbSplitEffect implements EffectDefinition<RgbSplitParams> {
  readonly id = 'rgb_split';
  readonly category = 'GLITCH' as const;
  readonly label = 'RGB Split';
  readonly description = 'Directional and radial chromatic channel separation';

  readonly defaultParams: RgbSplitParams = {
    kind: 'rgb_split',
    amount: 0.02,
    angle: 0,
    mode: 'directional',
    lumaProtection: 0.0,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'segmented',
      key: 'mode',
      label: 'Dispersion Mode',
      options: [
        { label: 'Directional', value: 'directional' },
        { label: 'Radial', value: 'radial' },
      ],
      default: 'directional',
    },
    {
      type: 'slider',
      key: 'amount',
      label: 'Offset Amount',
      min: 0.0,
      max: 0.1,
      step: 0.001,
      default: 0.02,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'angle',
      label: 'Angle',
      min: 0,
      max: 360,
      step: 1,
      default: 0,
      unit: '°',
      visibleIf: (params) => params.mode === 'directional',
    },
    {
      type: 'slider',
      key: 'lumaProtection',
      label: 'Luma Protection',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.0,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uAmountLoc: WebGLUniformLocation | null = null;
  private uAngleLoc: WebGLUniformLocation | null = null;
  private uModeLoc: WebGLUniformLocation | null = null;
  private uLumaProtectionLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, RGB_SPLIT_VS, RGB_SPLIT_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uAmountLoc = gl.getUniformLocation(this.program, 'u_amount');
    this.uAngleLoc = gl.getUniformLocation(this.program, 'u_angle');
    this.uModeLoc = gl.getUniformLocation(this.program, 'u_mode');
    this.uLumaProtectionLoc = gl.getUniformLocation(this.program, 'u_lumaProtection');
  }

  render(context: EffectRenderContext, params: RgbSplitParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.uniform1f(this.uAmountLoc, params.amount);
    const radians = (params.angle * Math.PI) / 180.0;
    gl.uniform1f(this.uAngleLoc, radians);
    gl.uniform1i(this.uModeLoc, params.mode === 'radial' ? 1 : 0);
    gl.uniform1f(this.uLumaProtectionLoc, params.lumaProtection);

    drawFullscreenQuad(gl, quad);
  }

  dispose(gl?: WebGL2RenderingContext): void {
    if (gl && this.program) {
      gl.deleteProgram(this.program);
    }
    this.program = null;
  }
}
