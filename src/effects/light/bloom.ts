/**
 * Sentry Multi-Scale Bloom Effect (Category: LIGHT)
 *
 * Implements physical linear-light bloom with soft-knee luminance thresholding,
 * multi-scale downsample pyramid blur, and linear additive blend.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { BloomParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const THRESHOLD_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const THRESHOLD_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_threshold;
uniform float u_softKnee;
out vec4 fragColor;

void main() {
  vec4 color = texture(u_source, v_texCoord);

  // Linear luminance (Rec. 709)
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

  // Soft-knee curve around threshold
  float knee = max(0.0001, u_threshold * u_softKnee);
  float soft = lum - u_threshold + knee;
  soft = clamp(soft, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee);

  float weight = max(soft, lum - u_threshold);
  float factor = max(0.0, weight / max(lum, 0.00001));

  fragColor = vec4(color.rgb * factor, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform sampler2D u_bloom;
uniform float u_strength;
out vec4 fragColor;

void main() {
  vec4 base = texture(u_source, v_texCoord);
  vec4 bloom = texture(u_bloom, v_texCoord);

  // Add bloom in linear light
  vec3 outColor = base.rgb + bloom.rgb * u_strength;
  fragColor = vec4(outColor, base.a);
}
`;

export class BloomEffect implements EffectDefinition<BloomParams> {
  readonly id = 'bloom';
  readonly category = 'LIGHT' as const;
  readonly label = 'Bloom';
  readonly description = 'Soft-knee luminous bloom with pyramid-accelerated spread';

  readonly defaultParams: BloomParams = {
    kind: 'bloom',
    threshold: 0.62,
    softKnee: 0.5,
    strength: 0.55,
    spread: 0.033, // ~30px at 900px
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'threshold',
      label: 'Threshold',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.62,
    },
    {
      type: 'slider',
      key: 'softKnee',
      label: 'Soft Knee',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
    {
      type: 'slider',
      key: 'strength',
      label: 'Strength',
      min: 0.0,
      max: 2.0,
      step: 0.01,
      default: 0.55,
    },
    {
      type: 'slider',
      key: 'spread',
      label: 'Spread Radius',
      min: 0.002,
      max: 0.15,
      step: 0.001,
      default: 0.033,
      isSpatial: true,
    },
  ];

  private threshProgram: WebGLProgram | null = null;
  private uThresholdLoc: WebGLUniformLocation | null = null;
  private uSoftKneeLoc: WebGLUniformLocation | null = null;

  private compProgram: WebGLProgram | null = null;
  private uCompBloomLoc: WebGLUniformLocation | null = null;
  private uCompStrengthLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.threshProgram) return;

    this.threshProgram = createProgram(gl, THRESHOLD_VS, THRESHOLD_FS);
    this.uThresholdLoc = gl.getUniformLocation(this.threshProgram, 'u_threshold');
    this.uSoftKneeLoc = gl.getUniformLocation(this.threshProgram, 'u_softKnee');

    this.compProgram = createProgram(gl, THRESHOLD_VS, COMPOSITE_FS);
    this.uCompBloomLoc = gl.getUniformLocation(this.compProgram, 'u_bloom');
    this.uCompStrengthLoc = gl.getUniformLocation(this.compProgram, 'u_strength');
  }

  render(context: EffectRenderContext, params: BloomParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, longEdge, pool, blurRenderer } = context;
    if (!this.threshProgram) this.init(gl);
    if (!this.threshProgram || !this.compProgram) return;

    // Pass 1: Extract bright highlights with soft-knee curve
    const threshTarget = pool.acquire(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, threshTarget.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.threshProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    if (this.uThresholdLoc) gl.uniform1f(this.uThresholdLoc, params.threshold);
    if (this.uSoftKneeLoc) gl.uniform1f(this.uSoftKneeLoc, params.softKnee);

    drawFullscreenQuad(gl, quad);

    // Pass 2: Pyramid-accelerated Gaussian Blur
    const sigma = Math.max(0.5, params.spread * longEdge);
    const blurredTarget = blurRenderer.blur(
      gl,
      pool,
      quad,
      threshTarget.texture,
      width,
      height,
      sigma
    );

    // Release brightpass target
    pool.release(threshTarget);

    // Pass 3: Composite base + bloom in linear light
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.compProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurredTarget.texture);
    if (this.uCompBloomLoc) gl.uniform1i(this.uCompBloomLoc, 1);

    if (this.uCompStrengthLoc) gl.uniform1f(this.uCompStrengthLoc, params.strength);

    drawFullscreenQuad(gl, quad);

    // Release blurred bloom target
    pool.release(blurredTarget);
  }

  dispose(): void {
    this.threshProgram = null;
    this.compProgram = null;
  }
}
