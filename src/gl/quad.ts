/**
 * Fullscreen Quad Utility for WebGL2
 *
 * Provides a standardized VAO with positions (-1 to 1) and texture coordinates (0 to 1).
 */

export interface QuadGeometry {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  destroy: () => void;
}

export function createFullscreenQuad(gl: WebGL2RenderingContext): QuadGeometry {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create Vertex Array Object');
  }

  gl.bindVertexArray(vao);

  // Interleaved positions (x, y) and texture coordinates (u, v)
  // Two triangles covering NDC [-1, 1]
  // Positions: 2 floats, UVs: 2 floats -> 4 floats per vertex
  const vertices = new Float32Array([
    // pos.x, pos.y,   uv.u, uv.v
    -1.0, -1.0,        0.0, 0.0,
     1.0, -1.0,        1.0, 0.0,
    -1.0,  1.0,        0.0, 1.0,

    -1.0,  1.0,        0.0, 1.0,
     1.0, -1.0,        1.0, 0.0,
     1.0,  1.0,        1.0, 1.0,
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
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);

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

export function drawFullscreenQuad(gl: WebGL2RenderingContext, quad: QuadGeometry): void {
  gl.bindVertexArray(quad.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.bindVertexArray(null);
}
