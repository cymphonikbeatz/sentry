/**
 * Sentry Scanlines & CRT Distortion Effect (Category: GLITCH)
 *
 * Simulates cathode-ray tube phosphor scanline rasterization, beam sharpness,
 * spherical barrel curvature, and edge vignette.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { ScanlinesParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const SCANLINES_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const SCANLINES_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;

uniform float u_count;
uniform float u_intensity;
uniform float u_beamSharpness;
uniform float u_curvature;
uniform float u_vignette;
out vec4 fragColor;

vec2 applyCrtCurvature(vec2 uv, float curve) {
  if (curve <= 0.0001) return uv;
  vec2 centered = (uv - 0.5) * 2.0;
  vec2 offset = centered.yx / vec2(6.0 / curve, 4.0 / curve);
  centered = centered + centered * offset * offset;
  return centered * 0.5 + 0.5;
}

void main() {
  vec2 uv = applyCrtCurvature(v_texCoord, u_curvature);

  // Black out areas outside CRT glass tube
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec4 src = texture(u_source, uv);

  // Scanline sine wave modulation
  float scanlineWave = sin(uv.y * u_count * 3.14159265);
  // Beam sharpness modulation
  float scanline = pow(clamp(0.5 + 0.5 * scanlineWave, 0.0, 1.0), u_beamSharpness);
  vec3 rgb = src.rgb * mix(1.0, scanline, u_intensity);

  // Edge vignette falloff
  if (u_vignette > 0.0) {
    float vig = uv.x * (1.0 - uv.x) * uv.y * (1.0 - uv.y) * 16.0;
    vig = clamp(pow(max(0.0001, vig), u_vignette * 0.5), 0.0, 1.0);
    rgb *= vig;
  }

  fragColor = vec4(rgb, src.a);
}
`;

export class ScanlinesEffect implements EffectDefinition<ScanlinesParams> {
  readonly id = 'scanlines';
  readonly category = 'GLITCH' as const;
  readonly label = 'Scanlines & CRT';
  readonly description = 'Cathode-ray tube phosphor scanlines with barrel distortion';

  readonly defaultParams: ScanlinesParams = {
    kind: 'scanlines',
    count: 300,
    intensity: 0.4,
    beamSharpness: 1.2,
    curvature: 0.04,
    vignette: 0.25,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'count',
      label: 'Line Density',
      min: 50,
      max: 1000,
      step: 10,
      default: 300,
    },
    {
      type: 'slider',
      key: 'intensity',
      label: 'Scanline Intensity',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.4,
    },
    {
      type: 'slider',
      key: 'beamSharpness',
      label: 'Beam Sharpness',
      min: 0.2,
      max: 3.0,
      step: 0.1,
      default: 1.2,
    },
    {
      type: 'slider',
      key: 'curvature',
      label: 'CRT Curvature',
      min: 0.0,
      max: 0.3,
      step: 0.01,
      default: 0.04,
    },
    {
      type: 'slider',
      key: 'vignette',
      label: 'Corner Vignette',
      min: 0.0,
      max: 1.0,
      step: 0.02,
      default: 0.25,
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uCountLoc: WebGLUniformLocation | null = null;
  private uIntensityLoc: WebGLUniformLocation | null = null;
  private uBeamSharpnessLoc: WebGLUniformLocation | null = null;
  private uCurvatureLoc: WebGLUniformLocation | null = null;
  private uVignetteLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, SCANLINES_VS, SCANLINES_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uCountLoc = gl.getUniformLocation(this.program, 'u_count');
    this.uIntensityLoc = gl.getUniformLocation(this.program, 'u_intensity');
    this.uBeamSharpnessLoc = gl.getUniformLocation(this.program, 'u_beamSharpness');
    this.uCurvatureLoc = gl.getUniformLocation(this.program, 'u_curvature');
    this.uVignetteLoc = gl.getUniformLocation(this.program, 'u_vignette');
  }

  render(context: EffectRenderContext, params: ScanlinesParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.uSourceLoc, 0);

    gl.uniform1f(this.uCountLoc, params.count);
    gl.uniform1f(this.uIntensityLoc, params.intensity);
    gl.uniform1f(this.uBeamSharpnessLoc, params.beamSharpness);
    gl.uniform1f(this.uCurvatureLoc, params.curvature);
    gl.uniform1f(this.uVignetteLoc, params.vignette);

    drawFullscreenQuad(gl, quad);
  }

  dispose(gl?: WebGL2RenderingContext): void {
    if (gl && this.program) {
      gl.deleteProgram(this.program);
    }
    this.program = null;
  }
}
