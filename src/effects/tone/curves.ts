/**
 * Sentry Curves Tone Adjustment (Phase 4)
 *
 * Per-channel curve (RGB master + individual R/G/B).
 * Monotonic cubic spline (Fritsch-Carlson algorithm) to avoid overshoot.
 * Baked to a 256-entry 1D lookup texture on control-point change, sampled per pixel.
 * Applied on the sRGB-encoded value: linear -> sRGB -> sample LUT -> linear in one shader.
 */

import { EffectDefinition, EffectRenderContext } from '../registry';
import { CurvesParams, CurvePoint } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { LINEAR_SRGB_GLSL } from '../../gl/color';

/**
 * Fritsch-Carlson Monotonic Cubic Spline Interpolation
 * Guarantees monotonicity between monotonic control points (no unnatural ringing/overshoot).
 */
export function createMonotonicSpline(points: readonly CurvePoint[]): (x: number) => number {
  if (points.length === 0) {
    return (x: number) => x;
  }
  if (points.length === 1) {
    return () => points[0].y;
  }

  // Ensure points are sorted by x
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const n = sorted.length;
  const x = sorted.map((p) => p.x);
  const y = sorted.map((p) => p.y);

  // Compute secants (slopes of secant lines)
  const d: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = x[i + 1] - x[i];
    d[i] = dx === 0 ? 0 : (y[i + 1] - y[i]) / dx;
  }

  // Initialize tangents as average of secants
  const m: number[] = new Array(n);
  m[0] = d[0];
  for (let i = 1; i < n - 1; i++) {
    m[i] = (d[i - 1] + d[i]) / 2;
  }
  m[n - 1] = d[n - 2];

  // Apply Fritsch-Carlson monotonicity constraints
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / d[i];
      const beta = m[i + 1] / d[i];
      const dist = alpha * alpha + beta * beta;
      if (dist > 9) {
        const tau = 3 / Math.sqrt(dist);
        m[i] = tau * alpha * d[i];
        m[i + 1] = tau * beta * d[i];
      }
    }
  }

  return (val: number): number => {
    // Clamp to range
    if (val <= x[0]) return y[0];
    if (val >= x[n - 1]) return y[n - 1];

    // Find interval via binary search
    let low = 0;
    let high = n - 1;
    while (low < high - 1) {
      const mid = (low + high) >> 1;
      if (x[mid] <= val) {
        low = mid;
      } else {
        high = mid;
      }
    }

    const h = x[low + 1] - x[low];
    if (h === 0) return y[low];

    const t = (val - x[low]) / h;
    const t2 = t * t;
    const t3 = t2 * t;

    // Hermite basis functions
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    const interpolated = h00 * y[low] + h10 * h * m[low] + h01 * y[low + 1] + h11 * h * m[low + 1];
    return Math.max(0, Math.min(1, interpolated));
  };
}

/**
 * Bakes master, red, green, and blue curves into a 256x1 RGBA lookup table.
 * Evaluates individual color channel curves first, then passes through the master curve.
 */
export function bakeCurvesLut(params: CurvesParams): Uint8Array {
  const lut = new Uint8Array(256 * 4);

  const evalMaster = createMonotonicSpline(params.master.length > 0 ? params.master : [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  const evalRed = createMonotonicSpline(params.red.length > 0 ? params.red : [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  const evalGreen = createMonotonicSpline(params.green.length > 0 ? params.green : [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  const evalBlue = createMonotonicSpline(params.blue.length > 0 ? params.blue : [{ x: 0, y: 0 }, { x: 1, y: 1 }]);

  for (let i = 0; i < 256; i++) {
    const norm = i / 255;

    // Step 1: Channel curve
    const rChannel = evalRed(norm);
    const gChannel = evalGreen(norm);
    const bChannel = evalBlue(norm);

    // Step 2: Master curve applied on channel output
    const rOut = evalMaster(rChannel);
    const gOut = evalMaster(gChannel);
    const bOut = evalMaster(bChannel);

    const idx = i * 4;
    lut[idx] = Math.round(Math.max(0, Math.min(1, rOut)) * 255);
    lut[idx + 1] = Math.round(Math.max(0, Math.min(1, gOut)) * 255);
    lut[idx + 2] = Math.round(Math.max(0, Math.min(1, bOut)) * 255);
    lut[idx + 3] = 255;
  }

  return lut;
}

const CURVES_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const CURVES_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform sampler2D u_lut;
out vec4 fragColor;

${LINEAR_SRGB_GLSL}

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Convert linear physical RGB to perceptual sRGB for curve evaluation
  vec3 srgb = linearToSrgb(color.rgb);

  // Sample 256x1 LUT for each channel at normalized center of texel
  float r = texture(u_lut, vec2(srgb.r, 0.5)).r;
  float g = texture(u_lut, vec2(srgb.g, 0.5)).g;
  float b = texture(u_lut, vec2(srgb.b, 0.5)).b;

  // Convert back to physical linear light
  vec3 outLinear = srgbToLinear(vec3(r, g, b));

  fragColor = vec4(outLinear, color.a);
}
`;

export class CurvesEffect implements EffectDefinition<CurvesParams> {
  readonly id = 'curves';
  readonly label = 'Curves';
  readonly category = 'TONE';
  readonly description = 'Per-channel spline tone curve (Master RGB, Red, Green, Blue) in sRGB space.';

  readonly defaultParams: CurvesParams = {
    kind: 'curves',
    master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    red: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
  };

  readonly paramSchema = [];

  private program: WebGLProgram | null = null;
  private lutTexture: WebGLTexture | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uLutLoc: WebGLUniformLocation | null = null;
  private lastLutKey: string = '';

  private getLutKey(params: CurvesParams): string {
    return JSON.stringify([params.master, params.red, params.green, params.blue]);
  }

  render(ctx: EffectRenderContext, params: CurvesParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = ctx;

    if (!this.program) {
      this.program = createProgram(gl, CURVES_VS, CURVES_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uLutLoc = gl.getUniformLocation(this.program, 'u_lut');
    }

    if (!this.lutTexture) {
      this.lutTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.lutTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    const lutKey = this.getLutKey(params);
    if (lutKey !== this.lastLutKey) {
      const lutData = bakeCurvesLut(params);
      gl.bindTexture(gl.TEXTURE_2D, this.lutTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        256,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        lutData
      );
      this.lastLutKey = lutKey;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTexture);
    gl.uniform1i(this.uLutLoc, 1);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
    this.lutTexture = null;
    this.lastLutKey = '';
  }
}
