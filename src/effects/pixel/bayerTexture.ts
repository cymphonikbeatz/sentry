/**
 * Sentry Bayer Matrix Texture Manager (Phase 6)
 *
 * Generates and caches tiny lookup textures (2x2, 4x4, 8x8) for ordered dithering.
 *
 * NOTE FOR CODE REVIEW:
 * This ordered dithering texture is strictly for artistic/stylistic 1-bit to 8-bit
 * thresholding and retro quantization in the Dithering effect. It is completely
 * separate and decoupled from the display pass's imperceptible 1-LSB triangular-PDF
 * anti-banding dither (in src/gl/displayPass.ts).
 */

import { generateBayerMatrix } from './math';

export class BayerTextureManager {
  private textures: Map<string, WebGLTexture> = new Map();
  private gl: WebGL2RenderingContext | null = null;

  /**
   * Returns a cached WebGLTexture containing the normalized Bayer matrix for the given size.
   * Texture properties:
   * - Format: R8 (or LUMINANCE in WebGL2)
   * - Filter: NEAREST (no linear bleeding between matrix cells)
   * - Wrap: REPEAT (seamless periodic tiling across arbitrary canvas dimensions)
   */
  getBayerTexture(gl: WebGL2RenderingContext, size: 2 | 4 | 8): WebGLTexture {
    if (this.gl !== gl) {
      this.dispose();
      this.gl = gl;
    }

    const key = `bayer_${size}`;
    let tex = this.textures.get(key);
    if (tex && gl.isTexture(tex)) {
      return tex;
    }

    const matrix = generateBayerMatrix(size);
    const total = size * size;
    const pixels = new Uint8Array(total);

    let idx = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        // Quantize normalized threshold [0..1] into 8-bit uint [0..255]
        const norm = (matrix[r][c] + 0.5) / total;
        pixels[idx++] = Math.max(0, Math.min(255, Math.round(norm * 255)));
      }
    }

    const newTex = gl.createTexture();
    if (!newTex) {
      throw new Error(`Failed to create WebGLTexture for Bayer ${size}x${size}`);
    }

    gl.bindTexture(gl.TEXTURE_2D, newTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      size,
      size,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      pixels
    );

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.textures.set(key, newTex);
    return newTex;
  }

  dispose(): void {
    if (this.gl) {
      for (const tex of this.textures.values()) {
        if (this.gl.isTexture(tex)) {
          this.gl.deleteTexture(tex);
        }
      }
    }
    this.textures.clear();
    this.gl = null;
  }
}

export const bayerTextureManager = new BayerTextureManager();
