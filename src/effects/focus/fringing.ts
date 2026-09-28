/**
 * Sentry Chromatic Fringing Effect (Category: FOCUS)
 *
 * Implements chromatic aberration with horizontal and radial edge-growing modes.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { FringingParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const FRINGING_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRINGING_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_amount;      // Normalized shift relative to image long edge
uniform int u_mode;          // 0 = horizontal, 1 = radial
uniform vec2 u_resolution;
out vec4 fragColor;

void main() {
  vec2 delta = vec2(0.0);

  if (u_mode == 0) {
    // Horizontal chromatic split
    delta = vec2(u_amount, 0.0);
  } else {
    // Radial chromatic split: grows toward outer boundaries
    vec2 center = vec2(0.5, 0.5);
    vec2 toCoord = v_texCoord - center;
    float len = length(toCoord);
    if (len > 0.0001) {
      delta = (toCoord / len) * (len * u_amount * 2.0);
    }
  }

  // Sample red shifted -delta, green unshifted, blue shifted +delta
  vec2 rCoord = clamp(v_texCoord - delta, 0.0, 1.0);
  vec2 gCoord = v_texCoord;
  vec2 bCoord = clamp(v_texCoord + delta, 0.0, 1.0);

  float r = texture(u_source, rCoord).r;
  float g = texture(u_source, gCoord).g;
  float b = texture(u_source, bCoord).b;
  float a = texture(u_source, gCoord).a;

  fragColor = vec4(r, g, b, a);
}
`;

export class FringingEffect implements EffectDefinition<FringingParams> {
  readonly id = 'fringing';
  readonly category = 'FOCUS' as const;
  readonly label = 'Fringing';
  readonly description = 'Chromatic aberration separation (horizontal or radial)';

  readonly defaultParams: FringingParams = {
    kind: 'fringing',
    amount: 0.0022, // ~2px at 900px
    mode: 'horizontal',
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'amount',
      label: 'Fringe Amount',
      min: 0.0,
      max: 0.02,
      step: 0.0002,
      default: 0.0022,
      isSpatial: true,
    },
    {
      type: 'select',
      key: 'mode',
      label: 'Dispersion Mode',
      options: [
        { value: 'horizontal', label: 'Horizontal Split' },
        { value: 'radial', label: 'Radial (Edge Growing)' },
      ],
      default: 'horizontal',
    },
  ];

  private program: WebGLProgram | null = null;
  private uAmountLoc: WebGLUniformLocation | null = null;
  private uModeLoc: WebGLUniformLocation | null = null;
  private uResolutionLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, FRINGING_VS, FRINGING_FS);
    this.uAmountLoc = gl.getUniformLocation(this.program, 'u_amount');
    this.uModeLoc = gl.getUniformLocation(this.program, 'u_mode');
    this.uResolutionLoc = gl.getUniformLocation(this.program, 'u_resolution');
  }

  render(context: EffectRenderContext, params: FringingParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    if (this.uAmountLoc) gl.uniform1f(this.uAmountLoc, params.amount);
    if (this.uModeLoc) gl.uniform1i(this.uModeLoc, params.mode === 'radial' ? 1 : 0);
    if (this.uResolutionLoc) gl.uniform2f(this.uResolutionLoc, width, height);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
