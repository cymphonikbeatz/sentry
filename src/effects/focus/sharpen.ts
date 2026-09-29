/**
 * Sentry Sharpen Effect (Category: FOCUS, Phase 4)
 *
 * Unsharp Mask: blur backdrop, subtract from original scaled by amount,
 * add back where the difference exceeds threshold.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { SharpenParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

/**
 * Pure TypeScript reference function for unsharp mask algorithm.
 * Used for testing threshold and amount behavior.
 */
export function tsUnsharpMask(
  origRgb: [number, number, number],
  blurredRgb: [number, number, number],
  amount: number,
  threshold: number
): [number, number, number] {
  const diffR = origRgb[0] - blurredRgb[0];
  const diffG = origRgb[1] - blurredRgb[1];
  const diffB = origRgb[2] - blurredRgb[2];

  // Perceptual luminance of difference
  const diffLum = Math.abs(diffR) * 0.2126 + Math.abs(diffG) * 0.7152 + Math.abs(diffB) * 0.0722;

  if (diffLum > threshold) {
    return [
      Math.max(0.0, Math.min(1.0, origRgb[0] + diffR * amount)),
      Math.max(0.0, Math.min(1.0, origRgb[1] + diffG * amount)),
      Math.max(0.0, Math.min(1.0, origRgb[2] + diffB * amount)),
    ];
  }

  return [...origRgb];
}

const SHARPEN_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const SHARPEN_FS = `#version 300 es
precision highp float;

in vec2 v_texCoord;
uniform sampler2D u_source;
uniform sampler2D u_blurred;
uniform float u_amount;
uniform float u_threshold;
out vec4 fragColor;

void main() {
  vec4 orig = texture(u_source, v_texCoord);
  vec4 blur = texture(u_blurred, v_texCoord);

  vec3 diff = orig.rgb - blur.rgb;
  float diffLum = dot(abs(diff), vec3(0.2126, 0.7152, 0.0722));

  vec3 sharpened = orig.rgb;
  if (diffLum > u_threshold) {
    sharpened += diff * u_amount;
  }

  fragColor = vec4(clamp(sharpened, 0.0, 1.0), orig.a);
}
`;

export class SharpenEffect implements EffectDefinition<SharpenParams> {
  readonly id = 'sharpen';
  readonly category = 'FOCUS' as const;
  readonly label = 'Sharpen';
  readonly description = 'High-frequency unsharp mask with threshold and amount control.';

  readonly defaultParams: SharpenParams = {
    kind: 'sharpen',
    amount: 1.5,
    radius: 0.003, // ~6px at 2048px
    threshold: 0.01,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'amount',
      label: 'Amount',
      min: 0.0,
      max: 5.0,
      step: 0.1,
      default: 1.5,
    },
    {
      type: 'slider',
      key: 'radius',
      label: 'Radius',
      min: 0.0005,
      max: 0.02,
      step: 0.0005,
      default: 0.003,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'threshold',
      label: 'Threshold',
      min: 0.0,
      max: 0.2,
      step: 0.005,
      default: 0.01,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uBlurredLoc: WebGLUniformLocation | null = null;
  private uAmountLoc: WebGLUniformLocation | null = null;
  private uThresholdLoc: WebGLUniformLocation | null = null;

  render(context: EffectRenderContext, params: SharpenParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, longEdge, pool, blurRenderer } = context;

    if (!this.program) {
      this.program = createProgram(gl, SHARPEN_VS, SHARPEN_FS);
      this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
      this.uBlurredLoc = gl.getUniformLocation(this.program, 'u_blurred');
      this.uAmountLoc = gl.getUniformLocation(this.program, 'u_amount');
      this.uThresholdLoc = gl.getUniformLocation(this.program, 'u_threshold');
    }

    if (params.amount <= 0.001) {
      // Identity passthrough
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
      if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);
      if (this.uBlurredLoc) gl.uniform1i(this.uBlurredLoc, 1);
      if (this.uAmountLoc) gl.uniform1f(this.uAmountLoc, 0.0);
      if (this.uThresholdLoc) gl.uniform1f(this.uThresholdLoc, 1.0);
      drawFullscreenQuad(gl, quad);
      return;
    }

    const sigma = Math.max(0.5, params.radius * longEdge);
    const blurred = blurRenderer.blur(gl, pool, quad, sourceTexture, width, height, sigma);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc) gl.uniform1i(this.uSourceLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurred.texture);
    if (this.uBlurredLoc) gl.uniform1i(this.uBlurredLoc, 1);

    if (this.uAmountLoc) gl.uniform1f(this.uAmountLoc, params.amount);
    if (this.uThresholdLoc) gl.uniform1f(this.uThresholdLoc, params.threshold);

    drawFullscreenQuad(gl, quad);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    pool.release(blurred);
  }

  dispose(): void {
    this.program = null;
  }
}
