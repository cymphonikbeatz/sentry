/**
 * Sentry HSL Tone Adjustment (Phase 4)
 *
 * Hue (-180..180), Saturation (-100..100), Lightness (-100..100).
 * Perceptual HSL derived from the sRGB-encoded value.
 * Vectorized RGB<->HSL in GLSL, tested against a pure TS reference for round-trip accuracy.
 */

import { EffectDefinition, EffectRenderContext, SliderParamSchema } from '../registry';
import { HslParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { LINEAR_SRGB_GLSL } from '../../gl/color';

/**
 * Pure TypeScript reference implementations of RGB <-> HSL conversions.
 * Used for round-trip testing and validation against GLSL vectorized shaders.
 */
export function tsRgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const cMin = Math.min(r, g, b);
  const cMax = Math.max(r, g, b);
  const delta = cMax - cMin;
  const l = (cMax + cMin) * 0.5;
  let s = 0.0;
  let h = 0.0;

  if (delta > 1e-5) {
    s = l > 0.5 ? delta / (2.0 - cMax - cMin) : delta / (cMax + cMin);

    if (cMax === r) {
      h = (g - b) / delta + (g < b ? 6.0 : 0.0);
    } else if (cMax === g) {
      h = (b - r) / delta + 2.0;
    } else {
      h = (r - g) / delta + 4.0;
    }
    h /= 6.0; // Normalized [0, 1]
  }

  return [h, s, l];
}

function tsHueToRgb(p: number, q: number, tIn: number): number {
  let t = tIn;
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0 / 2.0) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

export function tsHslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 1e-5) {
    return [l, l, l];
  }

  const q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  const p = 2.0 * l - q;

  const r = tsHueToRgb(p, q, h + 1.0 / 3.0);
  const g = tsHueToRgb(p, q, h);
  const b = tsHueToRgb(p, q, h - 1.0 / 3.0);

  return [r, g, b];
}

export function tsApplyHsl(
  r: number,
  g: number,
  b: number,
  hueDeg: number,
  satPercent: number,
  lightPercent: number
): [number, number, number] {
  const [h, s, l] = tsRgbToHsl(r, g, b);

  let newH = (h + hueDeg / 360.0) % 1.0;
  if (newH < 0.0) newH += 1.0;

  const newS = Math.max(0.0, Math.min(1.0, s + satPercent / 100.0));
  const newL = Math.max(0.0, Math.min(1.0, l + lightPercent / 100.0));

  return tsHslToRgb(newH, newS, newL);
}

const HSL_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const HSL_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_hueDelta; // in normalized [0, 1]
uniform float u_satDelta; // in [-1.0, 1.0]
uniform float u_lightDelta; // in [-1.0, 1.0]
out vec4 fragColor;

${LINEAR_SRGB_GLSL}

vec3 rgbToHsl(vec3 c) {
  float cMin = min(c.r, min(c.g, c.b));
  float cMax = max(c.r, max(c.g, c.b));
  float delta = cMax - cMin;
  float l = (cMax + cMin) * 0.5;
  float s = 0.0;
  float h = 0.0;

  if (delta > 1e-5) {
    s = l > 0.5 ? delta / (2.0 - cMax - cMin) : delta / (cMax + cMin);

    if (cMax == c.r) {
      h = (c.g - c.b) / delta + (c.g < c.b ? 6.0 : 0.0);
    } else if (cMax == c.g) {
      h = (c.b - c.r) / delta + 2.0;
    } else {
      h = (c.r - c.g) / delta + 4.0;
    }
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hueToRgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0 / 2.0) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hslToRgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;

  if (s <= 1e-5) {
    return vec3(l);
  }

  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;

  return vec3(
    hueToRgb(p, q, h + 1.0 / 3.0),
    hueToRgb(p, q, h),
    hueToRgb(p, q, h - 1.0 / 3.0)
  );
}

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Convert linear light to sRGB
  vec3 srgb = linearToSrgb(color.rgb);

  // Convert sRGB to HSL
  vec3 hsl = rgbToHsl(srgb);

  // Apply adjustments
  float newH = fract(hsl.x + u_hueDelta);
  float newS = clamp(hsl.y + u_satDelta, 0.0, 1.0);
  float newL = clamp(hsl.z + u_lightDelta, 0.0, 1.0);

  // Convert HSL back to sRGB
  vec3 adjustedSrgb = hslToRgb(vec3(newH, newS, newL));

  // Convert back to physical linear light
  vec3 outLinear = srgbToLinear(adjustedSrgb);

  fragColor = vec4(outLinear, color.a);
}
`;

export class HslEffect implements EffectDefinition<HslParams> {
  readonly id = 'hsl';
  readonly label = 'HSL Adjustment';
  readonly category = 'TONE';
  readonly description = 'Adjust Hue (-180°..180°), Saturation (-100..100%), and Lightness (-100..100%).';

  readonly defaultParams: HslParams = {
    kind: 'hsl',
    hue: 0,
    saturation: 0,
    lightness: 0,
  };

  readonly paramSchema: SliderParamSchema[] = [
    {
      type: 'slider',
      key: 'hue',
      label: 'Hue',
      min: -180,
      max: 180,
      step: 1,
      default: 0,
      unit: '°',
    },
    {
      type: 'slider',
      key: 'saturation',
      label: 'Saturation',
      min: -100,
      max: 100,
      step: 1,
      default: 0,
      unit: '%',
    },
    {
      type: 'slider',
      key: 'lightness',
      label: 'Lightness',
      min: -100,
      max: 100,
      step: 1,
      default: 0,
      unit: '%',
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uHueDeltaLoc: WebGLUniformLocation | null = null;
  private uSatDeltaLoc: WebGLUniformLocation | null = null;
  private uLightDeltaLoc: WebGLUniformLocation | null = null;

  render(ctx: EffectRenderContext, params: HslParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = ctx;

    if (!this.program) {
      this.program = createProgram(gl, HSL_VS, HSL_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uHueDeltaLoc = gl.getUniformLocation(this.program, 'u_hueDelta');
      this.uSatDeltaLoc = gl.getUniformLocation(this.program, 'u_satDelta');
      this.uLightDeltaLoc = gl.getUniformLocation(this.program, 'u_lightDelta');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    const hueNorm = ((params.hue % 360) + 360) % 360 / 360.0;
    gl.uniform1f(this.uHueDeltaLoc, hueNorm);
    gl.uniform1f(this.uSatDeltaLoc, params.saturation / 100.0);
    gl.uniform1f(this.uLightDeltaLoc, params.lightness / 100.0);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.program = null;
  }
}
