/**
 * Sentry White Balance Adjustment (Phase 4)
 *
 * Temperature (Kelvin, 2000-12000) and Tint (-100..100).
 * Standard Planckian locus chromatic adaptation (Bradford CAT), computed in linear light.
 * At 6500K / Tint 0, matrix evaluates to identity (neutral).
 */

import { EffectDefinition, EffectRenderContext, SliderParamSchema } from '../registry';
import { WhiteBalanceParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

// Bradford CAT Matrices
const M_BFD = [
  0.8951, 0.2664, -0.1614,
  -0.7502, 1.7135, 0.0367,
  0.0389, -0.0685, 1.0296,
];

const M_BFD_INV = [
  0.986993, -0.147054, 0.159963,
  0.432305, 0.518360, 0.049335,
  -0.008529, 0.040043, 0.968487,
];

// sRGB <-> XYZ Matrices (D65)
const M_RGB_TO_XYZ = [
  0.4124564, 0.3575761, 0.1804375,
  0.2126729, 0.7151522, 0.0721750,
  0.0193339, 0.1191920, 0.9503041,
];

const M_XYZ_TO_RGB = [
  3.2404542, -1.5371385, -0.4985314,
  -0.9692660, 1.8760108, 0.0415560,
  0.0556434, -0.2040259, 1.0572252,
];

function multiply3x3(a: number[], b: number[]): number[] {
  const r = new Array(9).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        sum += a[row * 3 + k] * b[k * 3 + col];
      }
      r[row * 3 + col] = sum;
    }
  }
  return r;
}

function multiply3x3Vec3(m: number[], v: [number, number, number]): [number, number, number] {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/**
 * Calculates CIE 1931 (x, y) coordinates along Planckian / Daylight locus.
 */
export function kelvinToCieXy(tempK: number, tint: number = 0): { x: number; y: number } {
  const t = Math.max(1667, Math.min(25000, tempK));
  let x: number;

  if (t <= 4000) {
    x = -0.2661239 * (1e9 / (t * t * t)) - 0.2343580 * (1e6 / (t * t)) + 0.8776956 * (1e3 / t) + 0.179910;
  } else {
    x = -3.022590 * (1e9 / (t * t * t)) + 1.507073 * (1e6 / (t * t)) + 0.2871189 * (1e3 / t) + 0.244063;
  }

  let y = -3.000 * x * x + 2.870 * x - 0.275;

  // Apply tint along orthogonal green-magenta axis
  y += tint * 0.0005;

  return { x, y };
}

/**
 * Computes the 3x3 chromatic adaptation matrix for physical linear sRGB.
 * Column-major layout for WebGL uniformMatrix3fv.
 */
export function computeChromaticAdaptationMatrix(tempK: number, tint: number = 0): Float32Array {
  // If neutral D65 (~6500K) and no tint, return exact identity
  if (Math.abs(tempK - 6500) < 5 && Math.abs(tint) < 0.1) {
    return new Float32Array([
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
    ]);
  }

  // Target illuminant D65
  const x_d = 0.31272;
  const y_d = 0.32903;
  const X_d = x_d / y_d;
  const Y_d = 1.0;
  const Z_d = (1.0 - x_d - y_d) / y_d;
  const coneTarget = multiply3x3Vec3(M_BFD, [X_d, Y_d, Z_d]);

  // Source illuminant from temperature & tint
  const { x: x_s, y: y_s } = kelvinToCieXy(tempK, tint);
  const safeY = Math.max(0.01, y_s);
  const X_s = x_s / safeY;
  const Y_s = 1.0;
  const Z_s = (1.0 - x_s - safeY) / safeY;
  const coneSource = multiply3x3Vec3(M_BFD, [X_s, Y_s, Z_s]);

  // Diagonal cone scaling matrix (D)
  const D = [
    coneTarget[0] / coneSource[0], 0, 0,
    0, coneTarget[1] / coneSource[1], 0,
    0, 0, coneTarget[2] / coneSource[2],
  ];

  // M_XYZ = M_BFD_INV * D * M_BFD
  const M_XYZ = multiply3x3(M_BFD_INV, multiply3x3(D, M_BFD));

  // M_adapt = M_XYZ_TO_RGB * M_XYZ * M_RGB_TO_XYZ
  const M_adapt = multiply3x3(M_XYZ_TO_RGB, multiply3x3(M_XYZ, M_RGB_TO_XYZ));

  // Transpose from row-major to column-major for WebGL
  const colMajor = new Float32Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      colMajor[c * 3 + r] = M_adapt[r * 3 + c];
    }
  }

  return colMajor;
}

const WB_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const WB_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform mat3 u_matrix;
out vec4 fragColor;

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Apply chromatic adaptation in physical linear light
  vec3 adapted = u_matrix * color.rgb;

  fragColor = vec4(max(vec3(0.0), adapted), color.a);
}
`;

export class WhiteBalanceEffect implements EffectDefinition<WhiteBalanceParams> {
  readonly id = 'white_balance';
  readonly label = 'White Balance';
  readonly category = 'TONE';
  readonly description = 'Planckian chromatic adaptation in physical linear light (Kelvin + Tint).';

  readonly defaultParams: WhiteBalanceParams = {
    kind: 'white_balance',
    temperature: 6500,
    tint: 0,
  };

  readonly paramSchema: SliderParamSchema[] = [
    {
      type: 'slider',
      key: 'temperature',
      label: 'Temperature',
      min: 2000,
      max: 12000,
      step: 50,
      default: 6500,
      unit: 'K',
    },
    {
      type: 'slider',
      key: 'tint',
      label: 'Tint',
      min: -100,
      max: 100,
      step: 1,
      default: 0,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uMatrixLoc: WebGLUniformLocation | null = null;

  render(ctx: EffectRenderContext, params: WhiteBalanceParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = ctx;

    if (!this.program) {
      this.program = createProgram(gl, WB_VS, WB_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uMatrixLoc = gl.getUniformLocation(this.program, 'u_matrix');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    const matrix = computeChromaticAdaptationMatrix(params.temperature, params.tint);
    gl.uniformMatrix3fv(this.uMatrixLoc, false, matrix);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
  }
}
