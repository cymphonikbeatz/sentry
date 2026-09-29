/**
 * Sentry Radial Vignette Effect (Category: LIGHT)
 *
 * Implements smooth radial darkening in physical linear light with width-relative radii.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { VignetteParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const VIGNETTE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const VIGNETTE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_strength;
uniform float u_size;
uniform float u_feather;
uniform float u_aspect; // height / width
uniform vec2 u_center;

out vec4 fragColor;

void main() {
  vec4 src = texture(u_source, v_texCoord);

  // Center-relative coordinates scaled by width (prototype specification)
  vec2 coord = v_texCoord - u_center;
  coord.y *= u_aspect;
  float dist = length(coord);

  // Outer radius derived from size, inner radius modulated by feather
  float rOuter = u_size * 0.72;
  float rInner = rOuter * (1.0 - clamp(u_feather, 0.05, 0.95));

  float t = smoothstep(rInner, rOuter, dist);
  float vignetteFactor = 1.0 - t * (u_strength * 0.85);

  fragColor = vec4(src.rgb * clamp(vignetteFactor, 0.0, 1.0), src.a);
}
`;

export class VignetteEffect implements EffectDefinition<VignetteParams> {
  readonly id = 'vignette';
  readonly category = 'LIGHT' as const;
  readonly label = 'Vignette';
  readonly description = 'Radial edge falloff and corner shading in linear light';

  readonly defaultParams: VignetteParams = {
    kind: 'vignette',
    strength: 0.38,
    size: 0.72,
    feather: 0.47,
    centerX: 0.5,
    centerY: 0.5,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'strength',
      label: 'Strength',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.38,
    },
    {
      type: 'slider',
      key: 'size',
      label: 'Radius Size',
      min: 0.1,
      max: 1.5,
      step: 0.01,
      default: 0.72,
    },
    {
      type: 'slider',
      key: 'feather',
      label: 'Feather',
      min: 0.05,
      max: 0.95,
      step: 0.01,
      default: 0.47,
    },
    {
      type: 'slider',
      key: 'centerX',
      label: 'Center X',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
    {
      type: 'slider',
      key: 'centerY',
      label: 'Center Y',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
  ];

  private program: WebGLProgram | null = null;
  private uStrengthLoc: WebGLUniformLocation | null = null;
  private uSizeLoc: WebGLUniformLocation | null = null;
  private uFeatherLoc: WebGLUniformLocation | null = null;
  private uAspectLoc: WebGLUniformLocation | null = null;
  private uCenterLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, VIGNETTE_VS, VIGNETTE_FS);
    this.uStrengthLoc = gl.getUniformLocation(this.program, 'u_strength');
    this.uSizeLoc = gl.getUniformLocation(this.program, 'u_size');
    this.uFeatherLoc = gl.getUniformLocation(this.program, 'u_feather');
    this.uAspectLoc = gl.getUniformLocation(this.program, 'u_aspect');
    this.uCenterLoc = gl.getUniformLocation(this.program, 'u_center');
  }

  render(context: EffectRenderContext, params: VignetteParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    const cx = typeof params.centerX === 'number' ? params.centerX : 0.5;
    const cy = typeof params.centerY === 'number' ? params.centerY : 0.5;

    if (this.uStrengthLoc) gl.uniform1f(this.uStrengthLoc, params.strength);
    if (this.uSizeLoc) gl.uniform1f(this.uSizeLoc, params.size);
    if (this.uFeatherLoc) gl.uniform1f(this.uFeatherLoc, params.feather);
    if (this.uAspectLoc) gl.uniform1f(this.uAspectLoc, height / Math.max(1, width));
    if (this.uCenterLoc) gl.uniform2f(this.uCenterLoc, cx, cy);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
