/**
 * Sentry Analytic Light Streak Effect (Category: LIGHT)
 *
 * Implements an analytic line-segment glow with Gaussian cross-profile and tapered ends.
 * Computed entirely in an analytic single-pass shader with zero blur passes.
 */

import type { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { hexToLinearRgb } from '../../gl/color';
import { LightStreakParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const STREAK_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const STREAK_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform vec2 u_p1;
uniform vec2 u_p2;
uniform vec3 u_color;      // Linear RGB
uniform float u_intensity;
uniform float u_width;
uniform float u_softness;
uniform float u_aspect;    // height / width

out vec4 fragColor;

void main() {
  vec4 src = texture(u_source, v_texCoord);

  vec2 p1 = u_p1;
  vec2 p2 = u_p2;
  vec2 v = p2 - p1;
  float lenSq = dot(v, v);

  if (lenSq < 0.000001) {
    fragColor = src;
    return;
  }

  // Project current pixel onto segment
  vec2 p = v_texCoord;
  float t = clamp(dot(p - p1, v) / lenSq, 0.0, 1.0);
  vec2 closest = p1 + t * v;

  // Aspect-corrected distance to line segment
  vec2 diff = p - closest;
  diff.y *= u_aspect;
  float dist = length(diff);

  // Gaussian cross profile: width sets core, softness expands envelope
  float sigma = max(0.001, u_width * 0.5 + u_softness);
  float profile = exp(-(dist * dist) / (2.0 * sigma * sigma));

  // Tapered ends: smooth sinusoidal fade to zero at endpoints
  float taper = sin(3.14159265359 * t);

  // Linear additive streak light
  float streak = profile * taper * u_intensity;
  vec3 outRgb = src.rgb + u_color * streak;

  fragColor = vec4(outRgb, src.a);
}
`;

/**
 * Pure reference evaluation of streak intensity for testing and self-testing
 */
export function evaluateLightStreak(
  uv: { u: number; v: number },
  p1: { x?: number; y?: number; u?: number; v?: number },
  p2: { x?: number; y?: number; u?: number; v?: number },
  params: { width: number; softness: number; intensity: number },
  aspect: number = 1.0
): number {
  const p1x = p1.x ?? p1.u ?? 0;
  const p1y = p1.y ?? p1.v ?? 0;
  const p2x = p2.x ?? p2.u ?? 0;
  const p2y = p2.y ?? p2.v ?? 0;
  const vx = p2x - p1x;
  const vy = p2y - p1y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.000001) return 0.0;

  const t = Math.max(0.0, Math.min(1.0, ((uv.u - p1x) * vx + (uv.v - p1y) * vy) / lenSq));
  const closestX = p1x + t * vx;
  const closestY = p1y + t * vy;

  const diffX = uv.u - closestX;
  const diffY = (uv.v - closestY) * aspect;
  const dist = Math.sqrt(diffX * diffX + diffY * diffY);

  const sigma = Math.max(0.001, params.width * 0.5 + params.softness);
  const profile = Math.exp(-(dist * dist) / (2.0 * sigma * sigma));
  const taper = Math.sin(Math.PI * t);

  return profile * taper * params.intensity;
}

export class LightStreakEffect implements EffectDefinition<LightStreakParams> {
  readonly id = 'light_streak';
  readonly category = 'LIGHT' as const;
  readonly label = 'Light Streak';
  readonly description = 'Analytic anamorphic light streak with draggable handles';

  readonly defaultParams: LightStreakParams = {
    kind: 'light_streak',
    line: { x1: 0.2, y1: 0.5, x2: 0.8, y2: 0.5 },
    color: '#ffcf8a',
    intensity: 0.7,
    width: 0.022,
    softness: 0.028,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'line',
      key: 'line',
      label: 'Streak Line',
      default: { x1: 0.2, y1: 0.5, x2: 0.8, y2: 0.5 },
    },
    {
      type: 'color',
      key: 'color',
      label: 'Streak Color',
      default: '#ffcf8a',
    },
    {
      type: 'slider',
      key: 'intensity',
      label: 'Intensity',
      min: 0.0,
      max: 2.0,
      step: 0.02,
      default: 0.7,
    },
    {
      type: 'slider',
      key: 'width',
      label: 'Core Width',
      min: 0.001,
      max: 0.1,
      step: 0.001,
      default: 0.022,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'softness',
      label: 'Falloff Softness',
      min: 0.001,
      max: 0.1,
      step: 0.001,
      default: 0.028,
      isSpatial: true,
    },
  ];

  private program: WebGLProgram | null = null;
  private uP1Loc: WebGLUniformLocation | null = null;
  private uP2Loc: WebGLUniformLocation | null = null;
  private uColorLoc: WebGLUniformLocation | null = null;
  private uIntensityLoc: WebGLUniformLocation | null = null;
  private uWidthLoc: WebGLUniformLocation | null = null;
  private uSoftnessLoc: WebGLUniformLocation | null = null;
  private uAspectLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, STREAK_VS, STREAK_FS);
    this.uP1Loc = gl.getUniformLocation(this.program, 'u_p1');
    this.uP2Loc = gl.getUniformLocation(this.program, 'u_p2');
    this.uColorLoc = gl.getUniformLocation(this.program, 'u_color');
    this.uIntensityLoc = gl.getUniformLocation(this.program, 'u_intensity');
    this.uWidthLoc = gl.getUniformLocation(this.program, 'u_width');
    this.uSoftnessLoc = gl.getUniformLocation(this.program, 'u_softness');
    this.uAspectLoc = gl.getUniformLocation(this.program, 'u_aspect');
  }

  render(context: EffectRenderContext, params: LightStreakParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    const line = params.line || this.defaultParams.line;
    if (this.uP1Loc) gl.uniform2f(this.uP1Loc, line.x1, line.y1);
    if (this.uP2Loc) gl.uniform2f(this.uP2Loc, line.x2, line.y2);

    const [r, g, b] = hexToLinearRgb(params.color);
    if (this.uColorLoc) gl.uniform3f(this.uColorLoc, r, g, b);

    if (this.uIntensityLoc) gl.uniform1f(this.uIntensityLoc, params.intensity);
    if (this.uWidthLoc) gl.uniform1f(this.uWidthLoc, params.width);
    if (this.uSoftnessLoc) gl.uniform1f(this.uSoftnessLoc, params.softness);
    if (this.uAspectLoc) gl.uniform1f(this.uAspectLoc, height / Math.max(1, width));

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
