/**
 * Texture Utilities for WebGL2
 *
 * Source images are uploaded as SRGB8_ALPHA8 textures so the GPU decodes sRGB to linear
 * on sample and filters in physical linear light.
 * Removes UNPACK_FLIP_Y_WEBGL (which is ignored by ImageBitmap); orientation is handled
 * exclusively in fullscreen quad geometry.
 */

export interface TextureInfo {
  texture: WebGLTexture;
  width: number;
  height: number;
  destroy: () => void;
}

export function createTextureFromSource(
  gl: WebGL2RenderingContext,
  source: TexImageSource,
  options: {
    internalFormat?: number;
    format?: number;
    type?: number;
    generateMipmaps?: boolean;
    filter?: 'linear' | 'nearest';
  } = {}
): TextureInfo {
  const {
    internalFormat = gl.SRGB8_ALPHA8, // Auto-decodes sRGB -> linear on sample
    format = gl.RGBA,
    type = gl.UNSIGNED_BYTE,
    generateMipmaps = true,
    filter = 'linear',
  } = options;

  const texture = gl.createTexture();
  if (!texture) {
    throw new Error('Failed to create WebGL texture');
  }

  gl.bindTexture(gl.TEXTURE_2D, texture);

  // Upload image data directly to GPU memory without CPU copies
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    internalFormat,
    format,
    type,
    source
  );

  const filterMode = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  if (generateMipmaps && 'width' in source && (source.width as number) > 1) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterMode);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterMode);

  gl.bindTexture(gl.TEXTURE_2D, null);

  const width = 'width' in source ? (source.width as number) : 0;
  const height = 'height' in source ? (source.height as number) : 0;

  return {
    texture,
    width,
    height,
    destroy() {
      gl.deleteTexture(texture);
    },
  };
}

// Backward-compatible alias
export const createTextureFromImage = createTextureFromSource;
