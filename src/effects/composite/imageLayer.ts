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

uniform vec2 u_targetSize; // Target canvas dimensions (pixels)
uniform vec2 u_imageSize;  // Source image dimensions (pixels)
uniform vec2 u_offset;     // Position offset normalized to canvas
uniform vec2 u_scale;      // Scale vector (scale * scaleX, scale * scaleY)
uniform float u_fitScale;  // Fit scale factor
uniform float u_rotation;  // Rotation in radians
uniform bool u_flipH;      // Horizontal flip
uniform bool u_flipV;      // Vertical flip

out vec4 fragColor;

void main() {
  if (!u_hasImage || u_imageSize.x <= 0.0 || u_imageSize.y <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }

  // Convert WebGL texture coordinate (v=0 bottom, v=1 top) to screen space (y=0 top, y increases down)
  vec2 screenPos = vec2((v_texCoord.x - 0.5) * u_targetSize.x, (0.5 - v_texCoord.y) * u_targetSize.y);

  // Position offset: in screen space, +u_offset.y means shifted up (-y in screen space)
  vec2 centerPos = vec2(u_offset.x, -u_offset.y) * u_targetSize;
  vec2 relPx = screenPos - centerPos;

  // Inverse clockwise rotation in screen space (screen Y increases downward)
  float c = cos(u_rotation);
  float s = sin(u_rotation);
  vec2 rotPx = vec2(relPx.x * c + relPx.y * s,
                    -relPx.x * s + relPx.y * c);

  // Apply horizontal and vertical flipping
  if (u_flipH) rotPx.x = -rotPx.x;
  if (u_flipV) rotPx.y = -rotPx.y;

  // Total scale = user scale * fitScale
  vec2 totalScale = max(vec2(0.0001), abs(u_scale * u_fitScale));
  vec2 imgPx = rotPx / totalScale;

  // Convert unrotated, centered image pixel to [0, 1] texture UV.
  // Uploaded ImageBitmap row 0 (top of image) is at texture v = 0.0.
  // In our screen coordinate space, negative imgPx.y is top of image, mapping to uv.y < 0.5.
  vec2 uv = (imgPx / u_imageSize) + vec2(0.5, 0.5);

  // Transparent outside bounds (strict bounding box, no edge-clamp smear)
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
    scaleX: 1.0,
    scaleY: 1.0,
    offsetX: 0.0,
    offsetY: 0.0,
    rotation: 0.0,
    fit: 'none',
    flipH: false,
    flipV: false,
    maintainAspectRatio: true,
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
      min: 0.05,
      max: 5.0,
      step: 0.01,
      default: 1.0,
    },
    {
      type: 'slider',
      key: 'offsetX',
      label: 'Position X',
      min: -1.0,
      max: 1.0,
      step: 0.005,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'offsetY',
      label: 'Position Y',
      min: -1.0,
      max: 1.0,
      step: 0.005,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'rotation',
      label: 'Rotation',
      min: -180,
      max: 180,
      step: 0.01,
      default: 0.0,
      unit: '°',
    },
    {
      type: 'select',
      key: 'fit',
      label: 'Fit Mode',
      options: [
        { value: 'none', label: 'Original (1:1 Pixels)' },
        { value: 'contain', label: 'Contain (Fit Canvas)' },
        { value: 'cover', label: 'Cover (Fill Canvas)' },
      ],
      default: 'none',
    },
    {
      type: 'toggle',
      key: 'flipH',
      label: 'Flip Horizontal',
      default: false,
    },
    {
      type: 'toggle',
      key: 'flipV',
      label: 'Flip Vertical',
      default: false,
    },
    {
      type: 'toggle',
      key: 'maintainAspectRatio',
      label: 'Lock Aspect Ratio',
      default: true,
    },
  ];

  private program: WebGLProgram | null = null;
  private uImageLoc: WebGLUniformLocation | null = null;
  private uHasImageLoc: WebGLUniformLocation | null = null;
  private uTargetSizeLoc: WebGLUniformLocation | null = null;
  private uImageSizeLoc: WebGLUniformLocation | null = null;
  private uOffsetLoc: WebGLUniformLocation | null = null;
  private uScaleLoc: WebGLUniformLocation | null = null;
  private uFitScaleLoc: WebGLUniformLocation | null = null;
  private uRotationLoc: WebGLUniformLocation | null = null;
  private uFlipHLoc: WebGLUniformLocation | null = null;
  private uFlipVLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, IMAGE_LAYER_VS, IMAGE_LAYER_FS);
    this.uImageLoc = gl.getUniformLocation(this.program, 'u_image');
    this.uHasImageLoc = gl.getUniformLocation(this.program, 'u_hasImage');
    this.uTargetSizeLoc = gl.getUniformLocation(this.program, 'u_targetSize');
    this.uImageSizeLoc = gl.getUniformLocation(this.program, 'u_imageSize');
    this.uOffsetLoc = gl.getUniformLocation(this.program, 'u_offset');
    this.uScaleLoc = gl.getUniformLocation(this.program, 'u_scale');
    this.uFitScaleLoc = gl.getUniformLocation(this.program, 'u_fitScale');
    this.uRotationLoc = gl.getUniformLocation(this.program, 'u_rotation');
    this.uFlipHLoc = gl.getUniformLocation(this.program, 'u_flipH');
    this.uFlipVLoc = gl.getUniformLocation(this.program, 'u_flipV');
  }

  render(context: EffectRenderContext, params: ImageLayerParams): void {
    const { gl, quad, targetFramebuffer, width, height, layerTexture } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    const hasImage = !!layerTexture && layerTexture.width > 0 && layerTexture.height > 0;
    if (this.uHasImageLoc) gl.uniform1i(this.uHasImageLoc, hasImage ? 1 : 0);

    let fitScale = 1.0;
    if (hasImage && layerTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layerTexture.texture);
      if (this.uImageLoc) gl.uniform1i(this.uImageLoc, 0);

      const imgW = layerTexture.width;
      const imgH = layerTexture.height;
      if (this.uTargetSizeLoc) gl.uniform2f(this.uTargetSizeLoc, width, height);
      if (this.uImageSizeLoc) gl.uniform2f(this.uImageSizeLoc, imgW, imgH);

      const fitMode = params.fit || 'none';
      if (fitMode === 'cover') {
        fitScale = Math.max(width / imgW, height / imgH);
      } else if (fitMode === 'contain') {
        fitScale = Math.min(width / imgW, height / imgH);
      } else {
        fitScale = 1.0;
      }
    } else {
      if (this.uTargetSizeLoc) gl.uniform2f(this.uTargetSizeLoc, width, height);
      if (this.uImageSizeLoc) gl.uniform2f(this.uImageSizeLoc, 1, 1);
    }

    if (this.uFitScaleLoc) gl.uniform1f(this.uFitScaleLoc, fitScale);
    const baseScale = params.scale ?? 1.0;
    const sx = baseScale * (params.scaleX ?? 1.0);
    const sy = baseScale * (params.scaleY ?? 1.0);
    if (this.uScaleLoc) gl.uniform2f(this.uScaleLoc, sx, sy);
    if (this.uOffsetLoc) gl.uniform2f(this.uOffsetLoc, params.offsetX || 0.0, params.offsetY || 0.0);
    const rad = ((params.rotation || 0) * Math.PI) / 180.0;
    if (this.uRotationLoc) gl.uniform1f(this.uRotationLoc, rad);
    if (this.uFlipHLoc) gl.uniform1i(this.uFlipHLoc, params.flipH ? 1 : 0);
    if (this.uFlipVLoc) gl.uniform1i(this.uFlipVLoc, params.flipV ? 1 : 0);

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}
