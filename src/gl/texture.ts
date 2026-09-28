/**
 * Texture Utilities for WebGL2
 *
 * Provides GPU texture allocation and explicit deletion for TexImageSource and ImageBitmap.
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
    flipY?: boolean;
    filter?: 'linear' | 'nearest';
  } = {}
): TextureInfo {
  const { flipY = true, filter = 'linear' } = options;

  const texture = gl.createTexture();
  if (!texture) {
    throw new Error('Failed to create WebGL texture');
  }

  gl.bindTexture(gl.TEXTURE_2D, texture);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);

  // Upload image data directly to GPU
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    source
  );

  const filterMode = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterMode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterMode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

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
