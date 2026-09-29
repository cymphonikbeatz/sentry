/**
 * Sentry Gaussian Blur Effect (Category: FOCUS, Phase 4)
 *
 * Standalone Gaussian blur exposing the gl/blur.ts pyramid engine as its own layer,
 * fully replacing the backdrop.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { GaussianBlurParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const COPY_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const COPY_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
out vec4 fragColor;

void main() {
  fragColor = texture(u_source, v_texCoord);
}
`;

export class GaussianBlurEffect implements EffectDefinition<GaussianBlurParams> {
  readonly id = 'gaussian_blur';
  readonly category = 'FOCUS' as const;
  readonly label = 'Gaussian Blur';
  readonly description = 'Standalone multi-scale Gaussian blur pyramid.';

  readonly defaultParams: GaussianBlurParams = {
    kind: 'gaussian_blur',
    radius: 0.02,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'radius',
      label: 'Radius',
      min: 0.001,
      max: 0.1,
      step: 0.001,
      default: 0.02,
      isSpatial: true,
    },
  ];

  private copyProgram: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;

  render(context: EffectRenderContext, params: GaussianBlurParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, longEdge, pool, blurRenderer } = context;

    if (!this.copyProgram) {
      this.copyProgram = createProgram(gl, COPY_VS, COPY_FS);
      this.uSourceLoc = gl.getUniformLocation(this.copyProgram, 'u_source');
    }

    const sigma = Math.max(0.5, params.radius * longEdge);
    const blurred = blurRenderer.blur(gl, pool, quad, sourceTexture, width, height, sigma);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.copyProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, blurred.texture);
    if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    pool.release(blurred);
  }

  dispose(): void {
    this.copyProgram = null;
  }
}
