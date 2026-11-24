/**
 * Sentry Effect Registry & Schema-Driven Parameter Engine (Phase 2 & Phase 3)
 *
 * Implements the extensible effect definition system.
 * Effects declare a paramSchema that the Settings UI consumes dynamically.
 * Spatial params are stored normalized to long edge and converted at render time.
 */

import { LayerParams, ExposureParams, SolidColorParams, LineSegment } from '../layers/types';
import { QuadGeometry, drawFullscreenQuad } from '../gl/quad';
import { createProgram } from '../gl/shader';
import { RenderTargetPool } from '../gl/renderTargetPool';
import { BlurRenderer } from '../gl/blur';
import { hexToLinearRgb } from '../gl/color';

import { SplitToneEffect } from './tone/splitTone';
import { BloomEffect } from './light/bloom';
import { SoftFocusEffect } from './focus/softFocus';
import { FringingEffect } from './focus/fringing';
import { VignetteEffect } from './light/vignette';
import { GrainEffect } from './texture/grain';
import { LightStreakEffect } from './light/lightStreak';
import { ImageLayerEffect } from './composite/imageLayer';
import { CurvesEffect } from './tone/curves';
import { HslEffect } from './tone/hsl';
import { WhiteBalanceEffect } from './tone/whiteBalance';
import { GaussianBlurEffect } from './focus/gaussianBlur';
import { SharpenEffect } from './focus/sharpen';
import { DustAndScratchesEffect } from './texture/dustAndScratches';
import { LightLeaksEffect } from './light/lightLeaks';
import { PaperTextureEffect } from './texture/paperTexture';

import { AsciiEffect } from './text/ascii';
import { BinaryCodeEffect } from './text/binary';
import { HexDumpEffect } from './text/hexDump';
import { BrailleEffect } from './text/braille';
import { EmojiEffect } from './text/emoji';
import { MorseCodeEffect } from './text/morse';
import { MatrixRainEffect } from './text/matrixRain';
import { TypewriterEffect } from './text/typewriter';

import { DitheringEffect } from './pixel/dithering';
import { HalftoneEffect } from './pixel/halftone';
import { DotsEffect } from './pixel/dots';
import { PixelateEffect } from './pixel/pixelate';
import { ThresholdEffect } from './pixel/threshold';
import { StipplingEffect } from './pixel/stippling';
import { HeatmapEffect } from './pixel/heatmap';
import { RisographEffect } from './pixel/risograph';
import { PointillismEffect } from './pixel/pointillism';

import { RgbSplitEffect } from './glitch/rgbSplit';
import { ScanlinesEffect } from './glitch/scanlines';
import { VhsEffect } from './glitch/vhs';
import { BlockGlitchEffect } from './glitch/blockGlitch';

export type EffectCategory =
  | 'TONE'
  | 'LIGHT'
  | 'FOCUS'
  | 'TEXTURE'
  | 'COMPOSITE'
  | 'TEXT'
  | 'PIXEL'
  | 'SYSTEMS'
  | 'LINE'
  | 'GLITCH';

import type { ComponentType } from 'react';

export interface BaseParamSchema {
  readonly key: string;
  readonly label: string;
  readonly visibleIf?: (params: any) => boolean;
  readonly dependsOn?: { readonly param: string; readonly value: any };
}

export interface SliderParamSchema extends BaseParamSchema {
  readonly type: 'slider';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
  readonly unit?: string;
  readonly isSpatial?: boolean; // If true, stored normalized to image long edge
}

export interface ToggleParamSchema extends BaseParamSchema {
  readonly type: 'toggle';
  readonly default: boolean;
}

export interface SelectParamSchema extends BaseParamSchema {
  readonly type: 'select';
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly default: string;
}

export interface ColorParamSchema extends BaseParamSchema {
  readonly type: 'color';
  readonly default: string;
}

export interface LineParamSchema extends BaseParamSchema {
  readonly type: 'line';
  readonly default: LineSegment;
}

export interface ImageParamSchema extends BaseParamSchema {
  readonly type: 'image';
  readonly default?: string;
}

export interface Vec2ParamSchema extends BaseParamSchema {
  readonly type: 'vec2';
  readonly default: { readonly x: number; readonly y: number };
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface SegmentedParamSchema extends BaseParamSchema {
  readonly type: 'segmented';
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly default: string;
}

export interface GroupParamSchema extends BaseParamSchema {
  readonly type: 'group';
  readonly description?: string;
}

export type ParamSchemaItem =
  | SliderParamSchema
  | ToggleParamSchema
  | SelectParamSchema
  | ColorParamSchema
  | LineParamSchema
  | ImageParamSchema
  | Vec2ParamSchema
  | SegmentedParamSchema
  | GroupParamSchema;

export interface CustomSettingsProps<P extends LayerParams = LayerParams> {
  layer: any;
  params: P;
  onChange: (params: P) => void;
}

export interface EffectRenderContext {
  gl: WebGL2RenderingContext;
  quad: QuadGeometry;
  sourceTexture: WebGLTexture;
  targetFramebuffer: WebGLFramebuffer;
  width: number;
  height: number;
  longEdge: number;
  seed: number;
  pool: RenderTargetPool;
  blurRenderer: BlurRenderer;
  layerTexture?: { texture: WebGLTexture; width: number; height: number } | null;
  time?: number;
}

export interface EffectDefinition<P extends LayerParams = LayerParams> {
  readonly id: string;
  readonly category: EffectCategory;
  readonly label: string;
  readonly description: string;
  readonly defaultParams: P;
  readonly paramSchema: readonly ParamSchemaItem[];
  readonly isLive?: boolean;
  readonly customSettingsComponent?: ComponentType<CustomSettingsProps<P>>;
  init?(gl: WebGL2RenderingContext): void;
  render(context: EffectRenderContext, params: P): void;
  dispose(): void;
}

// ============================================================================
// Standard Color Space Helper: Exact sRGB <-> Linear Transfer Functions
// ============================================================================
export { srgbToLinear, linearToSrgb, hexToLinearRgb } from '../gl/color';

// ============================================================================
// 1. Exposure Effect (Category: TONE)
// Applied in physical linear light: linearColor * 2^EV
// ============================================================================

const EXPOSURE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const EXPOSURE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform float u_multiplier;
out vec4 fragColor;

void main() {
  vec4 src = texture(u_source, v_texCoord);
  fragColor = vec4(src.rgb * u_multiplier, src.a);
}
`;

class ExposureEffect implements EffectDefinition<ExposureParams> {
  readonly id = 'exposure' as const;
  readonly category: EffectCategory = 'TONE';
  readonly label = 'Exposure';
  readonly description = 'Adjust physical exposure value in linear light';
  readonly defaultParams: ExposureParams = { kind: 'exposure', ev: 0.0 };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'ev',
      label: 'Exposure',
      min: -5.0,
      max: 5.0,
      step: 0.05,
      default: 0.0,
      unit: 'EV',
    },
  ];

  private program: WebGLProgram | null = null;
  private uSourceLoc: WebGLUniformLocation | null = null;
  private uMultiplierLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, EXPOSURE_VS, EXPOSURE_FS);
    this.uSourceLoc = gl.getUniformLocation(this.program, 'u_source');
    this.uMultiplierLoc = gl.getUniformLocation(this.program, 'u_multiplier');
  }

  render(context: EffectRenderContext, params: ExposureParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) {
      this.init(gl);
    }
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    if (this.uSourceLoc !== null) {
      gl.uniform1i(this.uSourceLoc, 0);
    }

    const multiplier = Math.pow(2.0, params.ev);
    if (this.uMultiplierLoc !== null) {
      gl.uniform1f(this.uMultiplierLoc, multiplier);
    }

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}

// ============================================================================
// 2. Solid Color Effect (Category: COMPOSITE)
// ============================================================================

const SOLID_COLOR_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const SOLID_COLOR_FS = `#version 300 es
precision highp float;
uniform vec3 u_color;
out vec4 fragColor;

void main() {
  fragColor = vec4(u_color, 1.0);
}
`;

class SolidColorEffect implements EffectDefinition<SolidColorParams> {
  readonly id = 'solid_color' as const;
  readonly category: EffectCategory = 'COMPOSITE';
  readonly label = 'Solid Color';
  readonly description = 'Uniform color fill for testing blend modes';
  readonly defaultParams: SolidColorParams = { kind: 'solid_color', color: '#ff8a4c' };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'color',
      key: 'color',
      label: 'Fill Color',
      default: '#ff8a4c',
    },
  ];

  private program: WebGLProgram | null = null;
  private uColorLoc: WebGLUniformLocation | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, SOLID_COLOR_VS, SOLID_COLOR_FS);
    this.uColorLoc = gl.getUniformLocation(this.program, 'u_color');
  }

  render(context: EffectRenderContext, params: SolidColorParams): void {
    const { gl, quad, targetFramebuffer, width, height } = context;
    if (!this.program) {
      this.init(gl);
    }
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    const [r, g, b] = hexToLinearRgb(params.color);
    if (this.uColorLoc !== null) {
      gl.uniform3f(this.uColorLoc, r, g, b);
    }

    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    this.program = null;
  }
}

// ============================================================================
// Effect Registry Map
// ============================================================================

export const effectRegistry: Record<string, EffectDefinition<any>> = {
  exposure: new ExposureEffect(),
  split_tone: new SplitToneEffect(),
  bloom: new BloomEffect(),
  soft_focus: new SoftFocusEffect(),
  fringing: new FringingEffect(),
  vignette: new VignetteEffect(),
  grain: new GrainEffect(),
  light_streak: new LightStreakEffect(),
  image_layer: new ImageLayerEffect(),
  solid_color: new SolidColorEffect(),
  curves: new CurvesEffect(),
  hsl: new HslEffect(),
  white_balance: new WhiteBalanceEffect(),
  gaussian_blur: new GaussianBlurEffect(),
  sharpen: new SharpenEffect(),
  dust_and_scratches: new DustAndScratchesEffect(),
  light_leaks: new LightLeaksEffect(),
  paper_texture: new PaperTextureEffect(),
  ascii: new AsciiEffect(),
  binary_code: new BinaryCodeEffect(),
  hex_dump: new HexDumpEffect(),
  braille: new BrailleEffect(),
  emoji: new EmojiEffect(),
  morse_code: new MorseCodeEffect(),
  matrix_rain: new MatrixRainEffect(),
  typewriter: new TypewriterEffect(),
  dithering: new DitheringEffect(),
  halftone: new HalftoneEffect(),
  dots: new DotsEffect(),
  pixelate: new PixelateEffect(),
  threshold: new ThresholdEffect(),
  stippling: new StipplingEffect(),
  heatmap: new HeatmapEffect(),
  risograph: new RisographEffect(),
  pointillism: new PointillismEffect(),
  rgb_split: new RgbSplitEffect(),
  scanlines: new ScanlinesEffect(),
  vhs: new VhsEffect(),
  block_glitch: new BlockGlitchEffect(),
};

export function getEffect(id: string): EffectDefinition<any> | undefined {
  return effectRegistry[id];
}

export function getEffectsByCategory(category: EffectCategory): EffectDefinition<any>[] {
  return Object.values(effectRegistry).filter((e) => e.category === category);
}

export function getAllEffects(): EffectDefinition<any>[] {
  return Object.values(effectRegistry);
}

export function disposeAllEffects(): void {
  for (const effect of Object.values(effectRegistry)) {
    effect.dispose();
  }
}
