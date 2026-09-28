/**
 * Final Display Pass for WebGL2
 *
 * Encodes linear accumulation buffer to sRGB with deterministic triangular-PDF dither
 * of ~1 LSB based strictly on pixel coordinates (no time input) to eliminate 8-bit banding.
 */

import { createProgram } from './shader';
import { QuadGeometry, drawFullscreenQuad } from './quad';

const DISPLAY_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DISPLAY_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_image;
out vec4 fragColor;

float linearToSrgbCh(float c) {
  c = max(0.0, c);
  return (c <= 0.0031308) ? (c * 12.92) : (1.055 * pow(c, 1.0 / 2.4) - 0.055);
}

vec3 linearToSrgb(vec3 c) {
  return vec3(linearToSrgbCh(c.r), linearToSrgbCh(c.g), linearToSrgbCh(c.b));
}

// Deterministic hash based exclusively on integer pixel coordinates gl_FragCoord.xy
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Triangular-PDF dither distribution [-1.0, 1.0], centered at 0.0
float tpdfDither(vec2 coord) {
  float r1 = hash(coord);
  float r2 = hash(coord + vec2(19.17, 37.83));
  return (r1 + r2 - 1.0);
}

void main() {
  vec4 linearRaw = texture(u_image, v_texCoord);
  vec3 srgb = linearToSrgb(linearRaw.rgb);

  // Apply ~1 LSB triangular-PDF dither
  float dither = tpdfDither(gl_FragCoord.xy) / 255.0;
  vec3 dithered = srgb + vec3(dither);

  fragColor = vec4(clamp(dithered, 0.0, 1.0), 1.0);
}
`;

export class DisplayRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private uImageLoc: WebGLUniformLocation | null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, DISPLAY_VS, DISPLAY_FS);
    this.uImageLoc = gl.getUniformLocation(this.program, 'u_image');
  }

  render(
    texture: WebGLTexture,
    quad: QuadGeometry,
    canvasWidth: number,
    canvasHeight: number,
    imageWidth: number,
    imageHeight: number
  ): { x: number; y: number; width: number; height: number } {
    const gl = this.gl;

    // Default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Compute aspect-fit destination rect
    let destX = 0;
    let destY = 0;
    let destW = canvasWidth;
    let destH = canvasHeight;

    if (imageWidth > 0 && imageHeight > 0 && canvasWidth > 0 && canvasHeight > 0) {
      const canvasAspect = canvasWidth / canvasHeight;
      const imageAspect = imageWidth / imageHeight;

      if (canvasAspect > imageAspect) {
        destH = canvasHeight;
        destW = Math.round(destH * imageAspect);
        destX = Math.round((canvasWidth - destW) / 2);
      } else {
        destW = canvasWidth;
        destH = Math.round(destW / imageAspect);
        destY = Math.round((canvasHeight - destH) / 2);
      }
    }

    gl.viewport(destX, destY, destW, destH);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (this.uImageLoc !== null) {
      gl.uniform1i(this.uImageLoc, 0);
    }

    drawFullscreenQuad(gl, quad);

    return { x: destX, y: destY, width: destW, height: destH };
  }

  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}
