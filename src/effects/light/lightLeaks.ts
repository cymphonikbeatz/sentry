/**
 * Sentry Light Leaks Effect (Category: LIGHT, Phase 4)
 *
 * Procedural colored gradient bloom from a configurable screen edge/corner,
 * color/intensity/position/spread, additive in physical linear light.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { LightLeaksParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { hexToLinearRgb } from '../../gl/color';

const LIGHT_LEAKS_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const LIGHT_LEAKS_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform vec3 u_leakColorLinear;
uniform float u_intensity;
uniform vec2 u_origin;
uniform float u_spread;
uniform float u_aspectRatio; // width / height
out vec4 fragColor;

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Scaled coordinates relative to origin to maintain circular/elliptical bloom
  vec2 diff = v_texCoord - u_origin;
  diff.x *= u_aspectRatio;

  float dist = length(diff);

  // Smooth quadratic/exponential falloff for filmic bloom
  float sigma = max(0.05, u_spread);
  float falloff = exp(-dist * dist / (2.0 * sigma * sigma));

  // Secondary soft outer halo
  float halo = exp(-dist / (sigma * 1.5)) * 0.35;
  float totalIntensity = (falloff + halo) * u_intensity;

  // Additive blend in physical linear light
  vec3 leakRgb = u_leakColorLinear * totalIntensity;
  vec3 outRgb = color.rgb + leakRgb;

  fragColor = vec4(outRgb, color.a);
}
`;

export class LightLeaksEffect implements EffectDefinition<LightLeaksParams> {
  readonly id = 'light_leaks';
  readonly category = 'LIGHT' as const;
  readonly label = 'Light Leaks';
  readonly description = 'Procedural colored gradient bloom from screen edges or corners.';

  readonly defaultParams: LightLeaksParams = {
    kind: 'light_leaks',
    color: '#ff8833',
    intensity: 0.8,
    position: 'top-left',
    spread: 0.9,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'color',
      key: 'color',
      label: 'Leak Color',
      default: '#ff8833',
    },
    {
      type: 'slider',
      key: 'intensity',
      label: 'Intensity',
      min: 0.0,
      max: 2.0,
      step: 0.05,
      default: 0.8,
    },
    {
      type: 'select',
      key: 'position',
      label: 'Position',
      options: [
        { value: 'top-left', label: 'Top Left' },
        { value: 'top-right', label: 'Top Right' },
        { value: 'bottom-left', label: 'Bottom Left' },
        { value: 'bottom-right', label: 'Bottom Right' },
        { value: 'center', label: 'Center' },
      ],
      default: 'top-left',
    },
    {
      type: 'slider',
      key: 'spread',
      label: 'Spread',
      min: 0.2,
      max: 2.0,
      step: 0.05,
      default: 0.9,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uLeakColorLoc: WebGLUniformLocation | null = null;
  private uIntensityLoc: WebGLUniformLocation | null = null;
  private uOriginLoc: WebGLUniformLocation | null = null;
  private uSpreadLoc: WebGLUniformLocation | null = null;
  private uAspectLoc: WebGLUniformLocation | null = null;

  private getOriginCoords(pos: string): [number, number] {
    switch (pos) {
      case 'top-left':
        return [0.0, 1.0];
      case 'top-right':
        return [1.0, 1.0];
      case 'bottom-left':
        return [0.0, 0.0];
      case 'bottom-right':
        return [1.0, 0.0];
      case 'center':
      default:
        return [0.5, 0.5];
    }
  }

  render(context: EffectRenderContext, params: LightLeaksParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;

    if (!this.program) {
      this.program = createProgram(gl, LIGHT_LEAKS_VS, LIGHT_LEAKS_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uLeakColorLoc = gl.getUniformLocation(this.program, 'u_leakColorLinear');
      this.uIntensityLoc = gl.getUniformLocation(this.program, 'u_intensity');
      this.uOriginLoc = gl.getUniformLocation(this.program, 'u_origin');
      this.uSpreadLoc = gl.getUniformLocation(this.program, 'u_spread');
      this.uAspectLoc = gl.getUniformLocation(this.program, 'u_aspectRatio');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);

    const [originX, originY] = this.getOriginCoords(params.position);
    const colorLinear = hexToLinearRgb(params.color || '#ff8833');

    if (this.uLeakColorLoc) gl.uniform3f(this.uLeakColorLoc, colorLinear[0], colorLinear[1], colorLinear[2]);
    if (this.uIntensityLoc) gl.uniform1f(this.uIntensityLoc, params.intensity);
    if (this.uOriginLoc) gl.uniform2f(this.uOriginLoc, originX, originY);
    if (this.uSpreadLoc) gl.uniform1f(this.uSpreadLoc, params.spread);
    if (this.uAspectLoc) gl.uniform1f(this.uAspectLoc, width / Math.max(1, height));

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
  }
}
