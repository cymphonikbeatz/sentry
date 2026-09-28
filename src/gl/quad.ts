/**
 * Fullscreen Quad Utility for WebGL2
 *
 * Provides standardized VAOs with positions (-1 to 1) and texture coordinates (0 to 1).
 * Handles vertical orientation flip for ImageBitmap sources in exactly one place.
 */

export interface QuadGeometry {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  destroy: () => void;
}

export function createFullscreenQuad(
  gl: WebGL2RenderingContext,
  flipV: boolean = true
): QuadGeometry {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create Vertex Array Object');
  }

  gl.bindVertexArray(vao);

  // When flipV is true (default for ImageBitmap sources decoded with 'from-image'),
  // top NDC (+1.0) maps to v=0.0 and bottom NDC (-1.0) maps to v=1.0.
  const topV = flipV ? 0.0 : 1.0;
  const bottomV = flipV ? 1.0 : 0.0;

  const vertices = new Float32Array([
    // pos.x, pos.y,   uv.u, uv.v
    -1.0, -1.0,        0.0, bottomV,
     1.0, -1.0,        1.0, bottomV,
    -1.0,  1.0,        0.0, topV,

    -1.0,  1.0,        0.0, topV,
     1.0, -1.0,        1.0, bottomV,
     1.0,  1.0,        1.0, topV,
  ]);

  const vbo = gl.createBuffer();
  if (!vbo) {
    gl.deleteVertexArray(vao);
    throw new Error('Failed to create WebGL buffer');
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  const stride = 4 * Float32Array.BYTES_PER_ELEMENT;

  // Attribute 0: vec2 a_position
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);

  // Attribute 1: vec2 a_texCoord
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(
    1,
    2,
    gl.FLOAT,
    false,
    stride,
    2 * Float32Array.BYTES_PER_ELEMENT
  );

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return {
    vao,
    vbo,
    destroy() {
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
    },
  };
}

export function drawFullscreenQuad(
  gl: WebGL2RenderingContext,
  quad: QuadGeometry
): void {
  gl.bindVertexArray(quad.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.bindVertexArray(null);
}
