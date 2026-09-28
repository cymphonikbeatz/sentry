/**
 * Passthrough Shader & Renderer for WebGL2
 *
 * Renders an image texture to the canvas unmodified with aspect-fit geometry.
 */

import { createProgram } from './shader';
import { QuadGeometry, drawFullscreenQuad } from './quad';

const PASSTHROUGH_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;

out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const PASSTHROUGH_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_image;

out vec4 fragColor;

void main() {
  fragColor = texture(u_image, v_texCoord);
}
`;

export interface PassthroughRenderer {
  program: WebGLProgram;
  uImageLocation: WebGLUniformLocation | null;
  render: (
    texture: WebGLTexture,
    quad: QuadGeometry,
    canvasWidth: number,
    canvasHeight: number,
    imageWidth: number,
    imageHeight: number,
    fitMode?: 'contain' | 'cover' | 'fill'
  ) => { x: number; y: number; width: number; height: number };
  destroy: () => void;
}

export function createPassthroughRenderer(gl: WebGL2RenderingContext): PassthroughRenderer {
  const program = createProgram(gl, PASSTHROUGH_VS, PASSTHROUGH_FS);
  const uImageLocation = gl.getUniformLocation(program, 'u_image');

  return {
    program,
    uImageLocation,
    render(
      texture: WebGLTexture,
      quad: QuadGeometry,
      canvasWidth: number,
      canvasHeight: number,
      imageWidth: number,
      imageHeight: number,
      fitMode: 'contain' | 'cover' | 'fill' = 'contain'
    ) {
      gl.useProgram(program);

      // Compute aspect ratio destination rect
      let destX = 0;
      let destY = 0;
      let destW = canvasWidth;
      let destH = canvasHeight;

      if (imageWidth > 0 && imageHeight > 0 && canvasWidth > 0 && canvasHeight > 0) {
        const canvasAspect = canvasWidth / canvasHeight;
        const imageAspect = imageWidth / imageHeight;

        if (fitMode === 'contain') {
          if (canvasAspect > imageAspect) {
            destH = canvasHeight;
            destW = Math.round(destH * imageAspect);
            destX = Math.round((canvasWidth - destW) / 2);
          } else {
            destW = canvasWidth;
            destH = Math.round(destW / imageAspect);
            destY = Math.round((canvasHeight - destH) / 2);
          }
        } else if (fitMode === 'cover') {
          if (canvasAspect > imageAspect) {
            destW = canvasWidth;
            destH = Math.round(destW / imageAspect);
            destY = Math.round((canvasHeight - destH) / 2);
          } else {
            destH = canvasHeight;
            destW = Math.round(destH * imageAspect);
            destX = Math.round((canvasWidth - destW) / 2);
          }
        }
      }

      // Bind texture to unit 0
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (uImageLocation !== null) {
        gl.uniform1i(uImageLocation, 0);
      }

      // Set viewport for fitted image
      gl.viewport(destX, destY, destW, destH);

      // Draw the fullscreen quad within the fitted viewport
      drawFullscreenQuad(gl, quad);

      return { x: destX, y: destY, width: destW, height: destH };
    },
    destroy() {
      gl.deleteProgram(program);
    },
  };
}
