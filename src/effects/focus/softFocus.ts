/**
 * Sentry Soft Focus Effect (Category: FOCUS)
 *
 * Implements ethereal glow/softening: out = mix(backdrop, gaussian(backdrop), mix).
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { SoftFocusParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const SOFT_FOCUS_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const SOFT_FOCUS_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform sampler2D u_blurred;
uniform float u_mix;
out vec4 fragColor;

void main() {
  vec4 sharp = texture(u_source, v_texCoord);
  vec4 blurred = texture(u_blurred, v_texCoord);

  fragColor = mix(sharp, blurred, clamp(u_mix, 0.0, 1.0));
}
`;

export class SoftFocusEffect implements EffectDefinition<SoftFocusParams> {
  readonly id = 'soft_focus';
  readonly category = 'FOCUS' as const;
  readonly label = 'Soft Focus';
  readonly description = 'Gaussian glow and romantic diffusion';

  readonly defaultParams: SoftFocusParams = {
    kind: 'soft_focus',
    radius: 0.028, // ~25px at 900px
    mix: 0.25,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'radius',
      label: 'Blur Radius',
      min: 0.001,
      max: 0.1,
      step: 0.001,
      default: 0.028,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'mix',
      label: 'Mix',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.25,
    },
  ];

  private program: WebGLProgram | null = null;
  private uBlurredLoc: WebGLUniformLocation | null = null;
  private uMixLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, SOFT_FOCUS_VS, SOFT_FOCUS_FS);
    this.uBlurredLoc = gl.getUniformLocation(this.program, 'u_blurred');
    this.uMixLoc = gl.getUniformLocation(this.program, 'u_mix');
  }

  render(context: EffectRenderContext, params: SoftFocusParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, longEdge, pool, blurRenderer } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    if (params.mix <= 0.001) {
      // Identity passthrough to target
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      if (this.uBlurredLoc) gl.uniform1i(this.uBlurredLoc, 1);
      if (this.uMixLoc) gl.uniform1f(this.uMixLoc, 0.0);
      drawFullscreenQuad(gl, quad);
      return;
    }

    const sigma = Math.max(0.5, params.radius * longEdge);
    const blurred = blurRenderer.blur(gl, pool, quad, sourceTexture, width, height, sigma);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurred.texture);
    if (this.uBlurredLoc) gl.uniform1i(this.uBlurredLoc, 1);

    if (this.uMixLoc) gl.uniform1f(this.uMixLoc, params.mix);

    drawFullscreenQuad(gl, quad);

    pool.release(blurred);
  }

  dispose(): void {
    this.program = null;
  }
}
