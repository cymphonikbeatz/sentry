/**
 * Sentry Image Layer Effect (Category: COMPOSITE)
 *
 * Implements secondary photo overlay (double exposure) with cover fit,
 * scale, offset, rotation, and strict transparent boundaries outside image extents.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { ImageLayerParams } from '../../layers/types';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';

const IMAGE_LAYER_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const IMAGE_LAYER_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_image;
uniform bool u_hasImage;

uniform float u_scale;
uniform vec2 u_offset;
uniform float u_rotation; // radians
uniform float u_imageAspect;  // imageWidth / imageHeight
uniform float u_targetAspect; // targetWidth / targetHeight

out vec4 fragColor;

void main() {
  if (!u_hasImage) {
    fragColor = vec4(0.0);
    return;
  }

  // Center coordinate around (0.5, 0.5)
  vec2 p = v_texCoord - vec2(0.5, 0.5);

  // Apply position offset (fractions of viewport)
  p -= u_offset;

  // Aspect ratio adjustment for cover fit
  float coverScale = 1.0;
  vec2 aspectCorrected = p;

  if (u_targetAspect > u_imageAspect) {
    // Target is wider: match width, overflow height
    aspectCorrected.y *= (u_targetAspect / u_imageAspect);
  } else {
    // Target is taller: match height, overflow width
    aspectCorrected.x *= (u_imageAspect / u_targetAspect);
  }

  // Apply inverse rotation
  float c = cos(-u_rotation);
  float s = sin(-u_rotation);
  vec2 rot = vec2(aspectCorrected.x * c - aspectCorrected.y * s,
                  aspectCorrected.x * s + aspectCorrected.y * c);

  // Apply user scale
  vec2 uv = (rot / max(0.01, u_scale)) + vec2(0.5, 0.5);

  // Transparent outside bounds (no edge clamp)
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
    return;
  }

  // Sample SRGB8_ALPHA8 texture (automatically converted to linear light in WebGL2)
  fragColor = texture(u_image, uv);
}
`;

export class ImageLayerEffect implements EffectDefinition<ImageLayerParams> {
  readonly id = 'image_layer';
  readonly category = 'COMPOSITE' as const;
  readonly label = 'Image Layer';
  readonly description = 'Secondary photo layer with scale, translation, rotation, and blend modes';

  readonly defaultParams: ImageLayerParams = {
    kind: 'image_layer',
    scale: 1.0,
    offsetX: 0.0,
    offsetY: 0.0,
    rotation: 0.0,
    fit: 'cover',
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'image',
      key: 'imageAssetId',
      label: 'Photo Asset',
    },
    {
      type: 'slider',
      key: 'scale',
      label: 'Scale',
      min: 0.5,
      max: 2.5,
      step: 0.01,
      default: 1.0,
    },
    {
      type: 'slider',
      key: 'offsetX',
      label: 'Position X',
      min: -0.5,
      max: 0.5,
      step: 0.01,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'offsetY',
      label: 'Position Y',
      min: -0.5,
      max: 0.5,
      step: 0.01,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'rotation',
      label: 'Rotation',
      min: 0,
      max: 360,
      step: 1,
      default: 0,
      unit: '°',
    },
  ];

  private program: WebGLProgram | null = null;
  private uImageLoc: WebGLUniformLocation | null = null;
  private uHasImageLoc: WebGLUniformLocation | null = null;
  private uScaleLoc: WebGLUniformLocation | null = null;
  private uOffsetLoc: WebGLUniformLocation | null = null;
  private uRotationLoc: WebGLUniformLocation | null = null;
  private uImageAspectLoc: WebGLUniformLocation | null = null;
  private uTargetAspectLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, IMAGE_LAYER_VS, IMAGE_LAYER_FS);
    this.uImageLoc = gl.getUniformLocation(this.program, 'u_image');
    this.uHasImageLoc = gl.getUniformLocation(this.program, 'u_hasImage');
    this.uScaleLoc = gl.getUniformLocation(this.program, 'u_scale');
    this.uOffsetLoc = gl.getUniformLocation(this.program, 'u_offset');
    this.uRotationLoc = gl.getUniformLocation(this.program, 'u_rotation');
    this.uImageAspectLoc = gl.getUniformLocation(this.program, 'u_imageAspect');
    this.uTargetAspectLoc = gl.getUniformLocation(this.program, 'u_targetAspect');
  }

  render(context: EffectRenderContext, params: ImageLayerParams): void {
    const { gl, quad, targetFramebuffer, width, height, layerTexture } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    const hasImage = !!layerTexture;
    if (this.uHasImageLoc) gl.uniform1i(this.uHasImageLoc, hasImage ? 1 : 0);

    if (hasImage && layerTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layerTexture.texture);
      if (this.uImageLoc) gl.uniform1i(this.uImageLoc, 0);

      const imgAspect = layerTexture.width / Math.max(1, layerTexture.height);
      const tgtAspect = width / Math.max(1, height);

      if (this.uImageAspectLoc) gl.uniform1f(this.uImageAspectLoc, imgAspect);
      if (this.uTargetAspectLoc) gl.uniform1f(this.uTargetAspectLoc, tgtAspect);
    }

    if (this.uScaleLoc) gl.uniform1f(this.uScaleLoc, params.scale || 1.0);
    if (this.uOffsetLoc) gl.uniform2f(this.uOffsetLoc, params.offsetX || 0.0, params.offsetY || 0.0);
    const rad = ((params.rotation || 0) * Math.PI) / 180.0;
    if (this.uRotationLoc) gl.uniform1f(this.uRotationLoc, rad);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
