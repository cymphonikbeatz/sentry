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

// Export pure TypeScript reference implementations of PCG integer hash for bit-identical testing
export function pcgHash2d(x: number, y: number): number {
  const ux = Math.imul(x >>> 0, 747796405) >>> 0;
  const uy = Math.imul(y >>> 0, 2891336453) >>> 0;
  const state = (ux + uy + 2891336453) >>> 0;
  const shift = ((state >>> 28) + 4) >>> 0;
  const word = Math.imul((state >>> shift) ^ state, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

export function tpdfDitherTs(x: number, y: number): number {
  const r1 = pcgHash2d(x, y) / 4294967296.0;
  const r2 = pcgHash2d(x + 1917, y + 3783) / 4294967296.0;
  return (r1 + r2 - 1.0) / 255.0;
}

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

// Deterministic 2D integer hash (PCG-style, uint, GLSL ES 3.00)
// Bit-identical across GPUs and platforms
uint pcgHash(uvec2 v) {
  uint state = v.x * 747796405u + v.y * 2891336453u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float uintToFloat(uint m) {
  return float(m) * (1.0 / 4294967296.0);
}

// Triangular-PDF dither of ~1 LSB centered at 0.0
float tpdfDither(uvec2 coord) {
  float r1 = uintToFloat(pcgHash(coord));
  float r2 = uintToFloat(pcgHash(coord + uvec2(1917u, 3783u)));
  return (r1 + r2 - 1.0);
}

void main() {
  vec4 linearRaw = texture(u_image, v_texCoord);
  vec3 srgb = linearToSrgb(linearRaw.rgb);

  // Apply ~1 LSB triangular-PDF dither using exact integer pixel coordinates
  uvec2 pixelCoord = uvec2(gl_FragCoord.xy);
  float dither = tpdfDither(pixelCoord) / 255.0;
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
    imageHeight: number,
    targetFramebuffer: WebGLFramebuffer | null = null,
    zoom: number = 1.0,
    panOffset: { x: number; y: number } = { x: 0, y: 0 }
  ): { x: number; y: number; width: number; height: number } {
    const gl = this.gl;

    // Target framebuffer (null = default screen/canvas)
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);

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

      if (zoom !== 1.0) {
        const cx = destX + destW / 2.0;
        const cy = destY + destH / 2.0;
        destW = Math.round(destW * zoom);
        destH = Math.round(destH * zoom);
        destX = Math.round(cx - destW / 2.0);
        destY = Math.round(cy - destH / 2.0);
      }

      if (panOffset.x !== 0) {
        destX += Math.round(panOffset.x);
      }
      if (panOffset.y !== 0) {
        // In WebGL viewport coordinates, y=0 is bottom edge.
        // Screen pan downwards (positive panOffset.y) shifts image downwards, which decreases destY.
        destY -= Math.round(panOffset.y);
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
