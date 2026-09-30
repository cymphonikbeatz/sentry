/**
 * Sentry Character-Grid Rendering Subsystem (Phase 5)
 *
 * Unified GPU compute + render pipeline powering all TEXT category effects.
 *
 * Architecture:
 * 1. Compute Pass (cellCompute):
 *    Divides image into an NxN grid of cells. Evaluates average linear RGB,
 *    luminance, and 2x4 sub-cell Braille dot bitmask per cell entirely on GPU.
 * 2. Background Blur Pass (optional):
 *    Reuses gl/blur.ts if drawBackground is active and backgroundBlur > 0.
 * 3. Render Pass (gridRender):
 *    Full-screen quad that maps each cell to its corresponding glyph in the
 *    FontAtlasTexture, applying color preservation, foreground/background tinting,
 *    and effect-specific animation or mapping rules.
 *
 * No CPU pixel readbacks. Zero per-frame allocations via RenderTargetPool.
 */

import { EffectRenderContext } from '../registry';
import { createProgram } from '../../gl/shader';
import { drawFullscreenQuad } from '../../gl/quad';
import { RenderTarget } from '../../gl/framebuffer';
import { hexToLinearRgb } from '../../gl/color';
import { FontAtlasTexture } from './atlas';
import { computeGridDimensions } from './math';

// ============================================================================
// 1. Cell Compute Shaders (GPU Compute-via-Fragment-Shader)
// ============================================================================

const CELL_COMPUTE_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const CELL_COMPUTE_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;
uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform vec2 u_cellSize;
uniform float u_threshold;
uniform bool u_invert;

out vec4 fragColor;

void main() {
  // Cell coordinate (0,0 is bottom-left in WebGL NDC)
  vec2 cellIndex = floor(gl_FragCoord.xy);
  if (cellIndex.x >= u_gridSize.x || cellIndex.y >= u_gridSize.y) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 cellStartUV = (cellIndex * u_cellSize) / u_imageSize;
  vec2 cellNormSize = u_cellSize / u_imageSize;

  vec3 avgColor = vec3(0.0);
  int brailleMask = 0;

  // 8 sub-cell dot weights for standard Unicode Braille (2 columns x 4 rows)
  // Unicode layout:
  // Col 0: row 0 (bit 0=1), row 1 (bit 1=2), row 2 (bit 2=4), row 3 (bit 6=64)
  // Col 1: row 0 (bit 3=8), row 1 (bit 4=16), row 2 (bit 5=32), row 3 (bit 7=128)
  // Note: in texture V coordinate, V=1 is top, V=0 is bottom
  int weightsCol0[4] = int[4](1, 2, 4, 64);
  int weightsCol1[4] = int[4](8, 16, 32, 128);

  for (int col = 0; col < 2; col++) {
    float u = cellStartUV.x + (float(col) + 0.5) * (cellNormSize.x * 0.5);
    for (int row = 0; row < 4; row++) {
      // Row 0 is top of cell, row 3 is bottom of cell
      float v = cellStartUV.y + (float(3 - row) + 0.5) * (cellNormSize.y * 0.25);
      vec3 sampleRgb = texture(u_source, vec2(u, v)).rgb;
      avgColor += sampleRgb * 0.125;

      float lum = dot(sampleRgb, vec3(0.2126, 0.7152, 0.0722));
      // Convert physical linear light to perceptual brightness for human-calibrated thresholding
      float percLum = (lum <= 0.0031308)
        ? (lum * 12.92)
        : (1.055 * pow(max(0.0, lum), 1.0 / 2.4) - 0.055);
      percLum = clamp(percLum, 0.0, 1.0);

      bool dotActive = u_invert ? (percLum < u_threshold) : (percLum >= u_threshold);
      if (dotActive) {
        int w = (col == 0) ? weightsCol0[row] : weightsCol1[row];
        brailleMask |= w;
      }
    }
  }

  // RGBA output: RGB = average linear color, A = normalized Braille bitmask (0..255)
  fragColor = vec4(avgColor, float(brailleMask) / 255.0);
}
`;

// ============================================================================
// 2. Character Grid Render Shaders
// ============================================================================

const GRID_RENDER_VS = `#version 300 es
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const GRID_RENDER_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;

uniform sampler2D u_source;      // Background source / blurred
uniform sampler2D u_cellTexture; // Downsampled cell data
uniform sampler2D u_atlas;       // Font atlas texture

uniform vec2 u_imageSize;
uniform vec2 u_gridSize;
uniform vec2 u_cellSize;
uniform vec2 u_atlasGrid; // (cols, rows)
uniform int u_glyphCount;
uniform int u_mode;       // 0:ASCII, 1:Binary, 2:Hex, 3:Braille, 4:Emoji, 5:Morse, 6:MatrixRain, 7:Typewriter

uniform vec3 u_foregroundColor;
uniform vec3 u_headColor;
uniform vec3 u_backgroundColor;
uniform float u_characterOpacity;
uniform bool u_preserveColors;
uniform bool u_drawBackground;

uniform float u_time;
uniform float u_speed;
uniform float u_paramA; // Mode-specific param A
uniform float u_paramB; // Mode-specific param B

out vec4 fragColor;

void main() {
  vec2 pixelCoord = v_texCoord * u_imageSize;
  vec2 cellIndex = floor(pixelCoord / u_cellSize);
  cellIndex = clamp(cellIndex, vec2(0.0), u_gridSize - 1.0);
  vec2 localUV = fract(pixelCoord / u_cellSize);

  // Sample cell average data
  vec2 cellSampleUV = (cellIndex + 0.5) / u_gridSize;
  vec4 cellData = texture(u_cellTexture, cellSampleUV);
  vec3 cellColor = cellData.rgb;
  float luminance = dot(cellColor, vec3(0.2126, 0.7152, 0.0722));
  luminance = clamp(luminance, 0.0, 1.0);

  // Perceptual brightness for human-calibrated glyph density mapping
  float percLum = (luminance <= 0.0031308)
    ? (luminance * 12.92)
    : (1.055 * pow(max(0.0, luminance), 1.0 / 2.4) - 0.055);
  percLum = clamp(percLum, 0.0, 1.0);

  int glyphIndex = 0;
  float glyphAlphaMod = 1.0;
  bool isHeadDroplet = false;

  // Effect-specific glyph selection & sub-cell coordinate transforms
  if (u_mode == 0) {
    // ASCII Mode (maps perceptual luminance to ramp: " .:-=+*#%@")
    float lum = u_paramB > 0.5 ? (1.0 - percLum) : percLum;
    glyphIndex = clamp(int(lum * float(u_glyphCount)), 0, u_glyphCount - 1);
  } else if (u_mode == 1) {
    // Binary Code Mode (visual density mapping with bias and spatial dither)
    float dither = fract(sin(dot(cellIndex, vec2(12.9898, 78.233))) * 43758.5453);
    float lum = clamp(percLum * u_paramA, 0.0, 1.0);
    if (lum < 0.22) {
      glyphIndex = 0; // Space
    } else if (lum < 0.65) {
      glyphIndex = dither > 0.35 ? 1 : 0; // Glyph '1'
    } else {
      glyphIndex = dither > 0.15 ? 2 : 1; // Glyph '0'
    }
  } else if (u_mode == 2) {
    // Hex Dump Mode (grouped in pairs matching a grid cell)
    int byteVal = clamp(int(percLum * 255.0), 0, 255);
    int digitHigh = byteVal / 16;
    int digitLow = byteVal - digitHigh * 16;
    int digit = (localUV.x < 0.5) ? digitHigh : digitLow;
    localUV.x = fract(localUV.x * 2.0);
    glyphIndex = clamp(digit, 0, 15);
  } else if (u_mode == 3) {
    // Braille Mode (indexed directly by 8-bit sub-cell dot pattern mask)
    int brailleMask = int(round(cellData.a * 255.0));
    glyphIndex = clamp(brailleMask, 0, 255);
  } else if (u_mode == 4) {
    // Emoji Mode (luminance-ordered curated set)
    glyphIndex = clamp(int(percLum * float(u_glyphCount)), 0, u_glyphCount - 1);
  } else if (u_mode == 5) {
    // Morse Code Mode (dot/dash combinations mapped to luminance bands)
    glyphIndex = clamp(int(percLum * float(u_glyphCount)), 0, u_glyphCount - 1);
  } else if (u_mode == 6) {
    // Matrix Rain Mode (falling character columns animated over time)
    float colSeed = cellIndex.x;
    float colRand = fract(sin(colSeed * 127.1) * 43758.5453);
    float colSpeed = (0.6 + colRand * 1.4) * u_speed * 12.0;
    float numRows = u_gridSize.y;
    float tailLen = max(4.0, u_paramA);
    float streamCycle = numRows + tailLen * 2.0;
    float headY = mod(u_time * colSpeed + colRand * streamCycle, streamCycle);

    // Row counting from top downwards
    float rowFromTop = (u_gridSize.y - 1.0) - cellIndex.y;
    float dist = headY - rowFromTop;

    // Mutate character over time
    float charSeed = fract(sin(dot(cellIndex, vec2(12.9898, 78.233)) + floor(u_time * 6.0)) * 43758.5453);
    glyphIndex = int(charSeed * float(u_glyphCount)) % u_glyphCount;

    float rainIntensity = 0.0;
    if (dist >= 0.0 && dist < tailLen) {
      rainIntensity = (1.0 - dist / tailLen);
      if (dist < 1.0) {
        isHeadDroplet = true;
      }
    }
    // Modulate stream brightness by photo luminance
    rainIntensity = rainIntensity * (0.3 + 0.7 * percLum) + 0.08 * percLum;
    glyphAlphaMod = rainIntensity;
  } else if (u_mode == 7) {
    // Typewriter Mode (reveals characters progressively on an animation timer)
    float rowFromTop = (u_gridSize.y - 1.0) - cellIndex.y;
    float cellLinearIndex = rowFromTop * u_gridSize.x + cellIndex.x;
    float totalCells = u_gridSize.x * u_gridSize.y;
    float progress = u_paramA;
    if (u_speed > 0.0) {
      // Continuous typing animation loops when speed > 0
      progress = mod(u_time * u_speed * 0.1, 1.0);
    }
    float revealCount = progress * totalCells;
    int lumIdx = clamp(int(percLum * float(u_glyphCount - 1)), 0, u_glyphCount - 2);

    if (cellLinearIndex < revealCount) {
      glyphIndex = lumIdx;
      glyphAlphaMod = 1.0;
    } else if (cellLinearIndex < revealCount + 1.0 && u_paramB > 0.5) {
      // Blinking cursor
      glyphIndex = u_glyphCount - 1; // Cursor character '_'
      glyphAlphaMod = step(0.5, fract(u_time * 4.0));
    } else {
      glyphAlphaMod = 0.0;
    }
  }

  // Lookup in font atlas
  float col = mod(float(glyphIndex), u_atlasGrid.x);
  float row = floor(float(glyphIndex) / u_atlasGrid.x);
  vec2 atlasUV = vec2((col + localUV.x) / u_atlasGrid.x, (row + (1.0 - localUV.y)) / u_atlasGrid.y);
  vec4 atlasSample = texture(u_atlas, atlasUV);

  // Background color (photo / blurred photo or flat background color)
  vec3 bg = u_drawBackground ? texture(u_source, v_texCoord).rgb : u_backgroundColor;

  // Foreground glyph color
  vec3 fg = u_preserveColors ? cellColor : u_foregroundColor;

  if (u_mode == 4) {
    // Emoji has intrinsic RGB colors from atlas
    fg = atlasSample.rgb;
  } else if (u_mode == 6) {
    fg = isHeadDroplet ? u_headColor : u_foregroundColor;
  }

  float glyphAlpha = atlasSample.a * glyphAlphaMod * u_characterOpacity;
  vec3 finalColor = mix(bg, fg, glyphAlpha);

  fragColor = vec4(finalColor, 1.0);
}
`;

export interface CommonTextParams {
  readonly cellSize: number; // Normalized spatial
  readonly characterOpacity: number;
  readonly color: string;
  readonly backgroundColor: string;
  readonly preserveColors: boolean;
  readonly drawBackground: boolean;
  readonly backgroundBlur: number;
}

export class TextSubsystemRenderer {
  private computeProgram: WebGLProgram | null = null;
  private renderProgram: WebGLProgram | null = null;
  private gl: WebGL2RenderingContext | null = null;

  // Compute Uniforms
  private uCompImageSizeLoc: WebGLUniformLocation | null = null;
  private uCompGridSizeLoc: WebGLUniformLocation | null = null;
  private uCompCellSizeLoc: WebGLUniformLocation | null = null;
  private uCompThresholdLoc: WebGLUniformLocation | null = null;
  private uCompInvertLoc: WebGLUniformLocation | null = null;

  // Render Uniforms
  private uRendSourceLoc: WebGLUniformLocation | null = null;
  private uRendCellTextureLoc: WebGLUniformLocation | null = null;
  private uRendAtlasLoc: WebGLUniformLocation | null = null;
  private uRendImageSizeLoc: WebGLUniformLocation | null = null;
  private uRendGridSizeLoc: WebGLUniformLocation | null = null;
  private uRendCellSizeLoc: WebGLUniformLocation | null = null;
  private uRendAtlasGridLoc: WebGLUniformLocation | null = null;
  private uRendGlyphCountLoc: WebGLUniformLocation | null = null;
  private uRendModeLoc: WebGLUniformLocation | null = null;
  private uRendForegroundColorLoc: WebGLUniformLocation | null = null;
  private uRendHeadColorLoc: WebGLUniformLocation | null = null;
  private uRendBackgroundColorLoc: WebGLUniformLocation | null = null;
  private uRendCharacterOpacityLoc: WebGLUniformLocation | null = null;
  private uRendPreserveColorsLoc: WebGLUniformLocation | null = null;
  private uRendDrawBackgroundLoc: WebGLUniformLocation | null = null;
  private uRendTimeLoc: WebGLUniformLocation | null = null;
  private uRendSpeedLoc: WebGLUniformLocation | null = null;
  private uRendParamALoc: WebGLUniformLocation | null = null;
  private uRendParamBLoc: WebGLUniformLocation | null = null;

  initialize(gl: WebGL2RenderingContext): void {
    if (this.gl === gl && this.computeProgram && this.renderProgram) return;
    this.gl = gl;

    // Compile compute pass program
    this.computeProgram = createProgram(gl, CELL_COMPUTE_VS, CELL_COMPUTE_FS);
    this.uCompImageSizeLoc = gl.getUniformLocation(this.computeProgram, 'u_imageSize');
    this.uCompGridSizeLoc = gl.getUniformLocation(this.computeProgram, 'u_gridSize');
    this.uCompCellSizeLoc = gl.getUniformLocation(this.computeProgram, 'u_cellSize');
    this.uCompThresholdLoc = gl.getUniformLocation(this.computeProgram, 'u_threshold');
    this.uCompInvertLoc = gl.getUniformLocation(this.computeProgram, 'u_invert');

    // Compile render pass program
    this.renderProgram = createProgram(gl, GRID_RENDER_VS, GRID_RENDER_FS);
    this.uRendSourceLoc = gl.getUniformLocation(this.renderProgram, 'u_source');
    this.uRendCellTextureLoc = gl.getUniformLocation(this.renderProgram, 'u_cellTexture');
    this.uRendAtlasLoc = gl.getUniformLocation(this.renderProgram, 'u_atlas');
    this.uRendImageSizeLoc = gl.getUniformLocation(this.renderProgram, 'u_imageSize');
    this.uRendGridSizeLoc = gl.getUniformLocation(this.renderProgram, 'u_gridSize');
    this.uRendCellSizeLoc = gl.getUniformLocation(this.renderProgram, 'u_cellSize');
    this.uRendAtlasGridLoc = gl.getUniformLocation(this.renderProgram, 'u_atlasGrid');
    this.uRendGlyphCountLoc = gl.getUniformLocation(this.renderProgram, 'u_glyphCount');
    this.uRendModeLoc = gl.getUniformLocation(this.renderProgram, 'u_mode');
    this.uRendForegroundColorLoc = gl.getUniformLocation(this.renderProgram, 'u_foregroundColor');
    this.uRendHeadColorLoc = gl.getUniformLocation(this.renderProgram, 'u_headColor');
    this.uRendBackgroundColorLoc = gl.getUniformLocation(this.renderProgram, 'u_backgroundColor');
    this.uRendCharacterOpacityLoc = gl.getUniformLocation(this.renderProgram, 'u_characterOpacity');
    this.uRendPreserveColorsLoc = gl.getUniformLocation(this.renderProgram, 'u_preserveColors');
    this.uRendDrawBackgroundLoc = gl.getUniformLocation(this.renderProgram, 'u_drawBackground');
    this.uRendTimeLoc = gl.getUniformLocation(this.renderProgram, 'u_time');
    this.uRendSpeedLoc = gl.getUniformLocation(this.renderProgram, 'u_speed');
    this.uRendParamALoc = gl.getUniformLocation(this.renderProgram, 'u_paramA');
    this.uRendParamBLoc = gl.getUniformLocation(this.renderProgram, 'u_paramB');
  }

  renderTextEffect(
    context: EffectRenderContext,
    atlas: FontAtlasTexture,
    mode: number,
    params: CommonTextParams,
    options?: {
      threshold?: number;
      invert?: boolean;
      speed?: number;
      paramA?: number;
      paramB?: number;
      headColor?: string;
    }
  ): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height, longEdge, pool, blurRenderer } = context;

    if (!this.computeProgram || !this.renderProgram || this.gl !== gl) {
      this.initialize(gl);
    }
    if (!this.computeProgram || !this.renderProgram) return;

    // Convert spatial cell size to physical pixel dimensions
    const cellPixels = Math.max(2, Math.round(params.cellSize * longEdge));
    const { gridX, gridY } = computeGridDimensions(width, height, cellPixels);

    // 1. COMPUTE PASS: Render to small gridX x gridY cell texture
    const cellTarget = pool.acquire(gridX, gridY);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cellTarget.framebuffer);
    gl.viewport(0, 0, gridX, gridY);
    gl.useProgram(this.computeProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    gl.uniform2f(this.uCompImageSizeLoc, width, height);
    gl.uniform2f(this.uCompGridSizeLoc, gridX, gridY);
    gl.uniform2f(this.uCompCellSizeLoc, cellPixels, cellPixels);
    gl.uniform1f(this.uCompThresholdLoc, options?.threshold ?? 0.5);
    gl.uniform1i(this.uCompInvertLoc, options?.invert ? 1 : 0);

    drawFullscreenQuad(gl, quad);

    // 2. BACKGROUND BLUR PASS (if background is drawn and blur > 0.2)
    let bgTexture = sourceTexture;
    let blurredTarget: RenderTarget | null = null;

    if (params.drawBackground && params.backgroundBlur > 0.2) {
      blurredTarget = blurRenderer.blur(gl, pool, quad, sourceTexture, width, height, params.backgroundBlur);
      bgTexture = blurredTarget.texture;
    }

    // 3. RENDER PASS: Render character grid to targetFramebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.renderProgram);

    // Texture Unit 0: Background source
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bgTexture);
    gl.uniform1i(this.uRendSourceLoc, 0);

    // Texture Unit 1: Downsampled cell data
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cellTarget.texture);
    gl.uniform1i(this.uRendCellTextureLoc, 1);

    // Texture Unit 2: Font atlas
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
    gl.uniform1i(this.uRendAtlasLoc, 2);

    gl.uniform2f(this.uRendImageSizeLoc, width, height);
    gl.uniform2f(this.uRendGridSizeLoc, gridX, gridY);
    gl.uniform2f(this.uRendCellSizeLoc, cellPixels, cellPixels);
    gl.uniform2f(this.uRendAtlasGridLoc, atlas.cols, atlas.rows);
    gl.uniform1i(this.uRendGlyphCountLoc, atlas.glyphCount);
    gl.uniform1i(this.uRendModeLoc, mode);

    const [fgR, fgG, fgB] = hexToLinearRgb(params.color || '#ffffff');
    gl.uniform3f(this.uRendForegroundColorLoc, fgR, fgG, fgB);

    const [headR, headG, headB] = hexToLinearRgb(options?.headColor || '#d1fae5');
    gl.uniform3f(this.uRendHeadColorLoc, headR, headG, headB);

    const [bgR, bgG, bgB] = hexToLinearRgb(params.backgroundColor || '#0b1017');
    gl.uniform3f(this.uRendBackgroundColorLoc, bgR, bgG, bgB);

    gl.uniform1f(this.uRendCharacterOpacityLoc, params.characterOpacity ?? 1.0);
    gl.uniform1i(this.uRendPreserveColorsLoc, params.preserveColors ? 1 : 0);
    gl.uniform1i(this.uRendDrawBackgroundLoc, params.drawBackground ? 1 : 0);

    const currentTime = context.time ?? performance.now() / 1000.0;
    gl.uniform1f(this.uRendTimeLoc, currentTime);
    gl.uniform1f(this.uRendSpeedLoc, options?.speed ?? 1.0);
    gl.uniform1f(this.uRendParamALoc, options?.paramA ?? 0.0);
    gl.uniform1f(this.uRendParamBLoc, options?.paramB ?? 0.0);

    drawFullscreenQuad(gl, quad);

    // 4. RESOURCE CLEANUP: Release intermediate pooled render targets
    pool.release(cellTarget);
    if (blurredTarget) {
      pool.release(blurredTarget);
    }
  }

  dispose(): void {
    if (this.gl) {
      if (this.computeProgram) {
        try { this.gl.deleteProgram(this.computeProgram); } catch {}
      }
      if (this.renderProgram) {
        try { this.gl.deleteProgram(this.renderProgram); } catch {}
      }
    }
    this.computeProgram = null;
    this.renderProgram = null;
    this.gl = null;
  }
}

// Global text subsystem renderer singleton
export const textSubsystem = new TextSubsystemRenderer();
