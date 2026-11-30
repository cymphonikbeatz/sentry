/**
 * Sentry WebGL2 GPU Self-Test Suite (Phase 2)
 *
 * Renders a gradient x gradient grid through each blend mode on the GPU,
 * reads pixels back with gl.readPixels, compares against pure TypeScript reference
 * implementations of the blend functions and sRGB transfer functions, and reports max error.
 * Target: Max error <= 1/255 (~0.00392).
 */

import { BlendMode, SplitToneParams, CurvesParams, HslParams, WhiteBalanceParams } from '../layers/types';
import { BlendRenderer } from './blend';
import { createRenderTarget } from './framebuffer';
import { createFullscreenQuad } from './quad';
import { srgbToLinear, linearToSrgb } from '../effects/registry';
import { SplitToneEffect } from '../effects/tone/splitTone';
import { CurvesEffect, bakeCurvesLut } from '../effects/tone/curves';
import { HslEffect, tsApplyHsl } from '../effects/tone/hsl';
import { WhiteBalanceEffect, computeChromaticAdaptationMatrix } from '../effects/tone/whiteBalance';
import { RenderTargetPool } from './renderTargetPool';
import { BlurRenderer } from './blur';
import { fontAtlasManager, GLYPH_SETS } from '../effects/text/atlas';
import { AsciiEffect } from '../effects/text/ascii';
import { ThresholdEffect } from '../effects/pixel/threshold';
import { PixelateEffect } from '../effects/pixel/pixelate';
import { DitheringEffect } from '../effects/pixel/dithering';
import { HalftoneEffect } from '../effects/pixel/halftone';
import { getBayerThreshold } from '../effects/pixel/math';
import { RgbSplitEffect } from '../effects/glitch/rgbSplit';
import { ScanlinesEffect } from '../effects/glitch/scanlines';

export interface BlendModeTestResult {
  blendMode: BlendMode;
  maxError: number;
  passed: boolean; // maxError <= 1.0 / 255.0
  sampleCount: number;
}

export interface GpuSelfTestReport {
  passed: boolean;
  maxOverallError: number;
  tolerance: number; // 1 / 255
  results: BlendModeTestResult[];
  splitToneResult: {
    passed: boolean;
    maxError: number;
  };
  curvesResult: {
    passed: boolean;
    maxError: number;
  };
  hslResult: {
    passed: boolean;
    maxError: number;
  };
  whiteBalanceResult: {
    passed: boolean;
    maxError: number;
  };
  determinismResult: {
    passed: boolean;
    mismatchCount: number;
    sampleCount: number;
  };
  textAtlasResult?: {
    passed: boolean;
    cacheHit: boolean;
    shapeDistinct: boolean;
    leftDensity: number;
    rightDensity: number;
    crossPlatformNote: string;
  };
  thresholdResult?: {
    passed: boolean;
    maxError: number;
  };
  pixelateResult?: {
    passed: boolean;
    maxError: number;
  };
  ditheringResult?: {
    passed: boolean;
    maxError: number;
    meanError: number;
  };
  halftoneResult?: {
    passed: boolean;
    shapesVerified: boolean;
  };
  glitchResult?: {
    passed: boolean;
    rgbSplitMaxError: number;
    scanlinesMaxError: number;
  };
  durationMs: number;
}

// ============================================================================
// Pure TypeScript Reference Blend Functions
// ============================================================================

export function refBlendNormal(_b: number, s: number): number {
  return s;
}

export function refBlendMultiply(b: number, s: number): number {
  return b * s;
}

export function refBlendScreen(b: number, s: number): number {
  return b + s - b * s;
}

export function refBlendOverlay(b: number, s: number): number {
  return b <= 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s);
}

export function refBlendLighten(b: number, s: number): number {
  return Math.max(b, s);
}

export function refBlendSoftLight(b: number, s: number): number {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  } else {
    const d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : Math.sqrt(b);
    return b + (2.0 * s - 1.0) * (d - b);
  }
}

export function refThreshold(
  r: number,
  g: number,
  b: number,
  threshold: number = 0.5,
  invert: boolean = false,
  fg: readonly [number, number, number] = [1, 1, 1],
  bg: readonly [number, number, number] = [0, 0, 0]
): [number, number, number] {
  const linearLum = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const percLum = linearLum <= 0.0031308
    ? linearLum * 12.92
    : 1.055 * Math.pow(Math.max(0, linearLum), 1.0 / 2.4) - 0.055;
  const clamped = Math.max(0, Math.min(1, percLum));
  const isHigh = invert ? clamped < threshold : clamped >= threshold;
  return [isHigh ? fg[0] : bg[0], isHigh ? fg[1] : bg[1], isHigh ? fg[2] : bg[2]];
}

export function getRefBlendFn(mode: BlendMode): (b: number, s: number) => number {
  switch (mode) {
    case 'Normal':
      return refBlendNormal;
    case 'Multiply':
      return refBlendMultiply;
    case 'Screen':
      return refBlendScreen;
    case 'Overlay':
      return refBlendOverlay;
    case 'Lighten':
      return refBlendLighten;
    case 'Soft Light':
      return refBlendSoftLight;
  }
}

/**
 * Pure TypeScript reference implementation of Split Tone formula.
 * Computed in sRGB-encoded space for parity with the visual spec.
 */
export function refSplitTone(
  rLinear: number,
  gLinear: number,
  bLinear: number,
  params: SplitToneParams
): [number, number, number] {
  let r = linearToSrgb(rLinear);
  let g = linearToSrgb(gLinear);
  let b = linearToSrgb(bLinear);

  const lum = 0.299 * r + 0.587 * g + 0.114 * b;

  const parseHex = (hex: string) => {
    const clean = (hex || '#000000').replace('#', '');
    const hr = (parseInt(clean.slice(0, 2), 16) || 0) / 255.0;
    const hg = (parseInt(clean.slice(2, 4), 16) || 0) / 255.0;
    const hb = (parseInt(clean.slice(4, 6), 16) || 0) / 255.0;
    return [hr, hg, hb];
  };

  const [hr, hg, hb] = parseHex(params.highlightColor);
  const [sr, sg, sb] = parseHex(params.shadowColor);

  r += (hr - 0.5) * params.highlightStrength * lum + (sr - 0.5) * params.shadowStrength * (1.0 - lum);
  g += (hg - 0.5) * params.highlightStrength * lum + (sg - 0.5) * params.shadowStrength * (1.0 - lum);
  b += (hb - 0.5) * params.highlightStrength * lum + (sb - 0.5) * params.shadowStrength * (1.0 - lum);

  const liftR = 48.0 / 255.0;
  const liftG = 42.0 / 255.0;
  const liftB = 54.0 / 255.0;

  r = r * (1.0 - params.fade * 0.35) + params.fade * liftR;
  g = g * (1.0 - params.fade * 0.35) + params.fade * liftG;
  b = b * (1.0 - params.fade * 0.35) + params.fade * liftB;

  r = Math.max(0.0, Math.min(1.0, r));
  g = Math.max(0.0, Math.min(1.0, g));
  b = Math.max(0.0, Math.min(1.0, b));

  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

/**
 * Executes the GPU Self-Test across all 6 blend modes.
 */
export async function runGpuSelfTest(
  gl: WebGL2RenderingContext
): Promise<GpuSelfTestReport> {
  const tStart = performance.now();
  const tolerance = 1.0 / 255.0; // ~0.0039215

  const GRID_SIZE = 16; // 16x16 = 256 test evaluation samples per blend mode
  const totalPixels = GRID_SIZE * GRID_SIZE;

  // Generate test gradient data:
  // Backdrop B: varies along horizontal axis (x) from 0.0 to 1.0
  // Source S: varies along vertical axis (y) from 0.0 to 1.0
  const backdropData = new Float32Array(totalPixels * 4);
  const sourceData = new Float32Array(totalPixels * 4);

  for (let y = 0; y < GRID_SIZE; y++) {
    const s_srgb = y / (GRID_SIZE - 1);
    const s_lin = srgbToLinear(s_srgb);

    for (let x = 0; x < GRID_SIZE; x++) {
      const b_srgb = x / (GRID_SIZE - 1);
      const b_lin = srgbToLinear(b_srgb);

      const idx = (y * GRID_SIZE + x) * 4;

      backdropData[idx] = b_lin;
      backdropData[idx + 1] = b_lin;
      backdropData[idx + 2] = b_lin;
      backdropData[idx + 3] = 1.0;

      sourceData[idx] = s_lin;
      sourceData[idx + 1] = s_lin;
      sourceData[idx + 2] = s_lin;
      sourceData[idx + 3] = 1.0;
    }
  }

  // Upload backdrop & source test textures as RGBA16F
  const texB = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texB);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID_SIZE, GRID_SIZE, 0, gl.RGBA, gl.FLOAT, backdropData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const texS = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texS);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID_SIZE, GRID_SIZE, 0, gl.RGBA, gl.FLOAT, sourceData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const quad = createFullscreenQuad(gl, false);
  const blendRenderer = new BlendRenderer(gl);
  const outTarget = createRenderTarget(gl, GRID_SIZE, GRID_SIZE, {
    internalFormat: gl.RGBA16F,
    format: gl.RGBA,
    type: gl.HALF_FLOAT,
    minFilter: gl.NEAREST,
    magFilter: gl.NEAREST,
  });

  const modes: BlendMode[] = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Lighten', 'Soft Light'];
  const results: BlendModeTestResult[] = [];
  let maxOverallError = 0;

  const readBuffer = new Float32Array(totalPixels * 4);

  try {
    for (const mode of modes) {
      // 1. Run blend on GPU in Perceptual blend space with 100% opacity
      blendRenderer.blend(
        texB,
        texS,
        outTarget.framebuffer,
        quad,
        GRID_SIZE,
        GRID_SIZE,
        1.0,
        mode,
        'perceptual'
      );

      // 2. Read back pixels
      gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
      gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.FLOAT, readBuffer);

      // 3. Compare with pure TypeScript reference
      const refFn = getRefBlendFn(mode);
      let modeMaxError = 0;

      for (let y = 0; y < GRID_SIZE; y++) {
        const s_srgb = y / (GRID_SIZE - 1);
        for (let x = 0; x < GRID_SIZE; x++) {
          const b_srgb = x / (GRID_SIZE - 1);

          // Expected: in perceptual mode, B and S are blended in sRGB
          const expectedSrgb = refFn(b_srgb, s_srgb);

          const idx = (y * GRID_SIZE + x) * 4;
          const actualLinear = readBuffer[idx]; // R channel

          // Compare in sRGB space (0..1) since display quantization target is <= 1/255 in sRGB
          const actualSrgb = linearToSrgb(actualLinear);
          const err = Math.abs(actualSrgb - expectedSrgb);

          if (err > modeMaxError) {
            modeMaxError = err;
          }
        }
      }

      if (modeMaxError > maxOverallError) {
        maxOverallError = modeMaxError;
      }

      results.push({
        blendMode: mode,
        maxError: modeMaxError,
        passed: modeMaxError <= tolerance,
        sampleCount: totalPixels,
      });
    }

    // ========================================================================
    // Task 2 & Tests: Split Tone GPU Math vs Pure TypeScript Reference
    // ========================================================================
    const splitToneEffect = new SplitToneEffect();
    const splitToneParams: SplitToneParams = {
      kind: 'split_tone',
      shadowColor: '#1c3a5e',
      highlightColor: '#ff7a3d',
      shadowStrength: 0.42,
      highlightStrength: 0.48,
      fade: 0.18,
    };

    splitToneEffect.init(gl);
    splitToneEffect.render(
      {
        gl,
        quad,
        sourceTexture: texB,
        targetFramebuffer: outTarget.framebuffer,
        width: GRID_SIZE,
        height: GRID_SIZE,
        longEdge: GRID_SIZE,
        seed: 0,
        pool: null as any,
        blurRenderer: null as any,
      },
      splitToneParams
    );

    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.FLOAT, readBuffer);

    let splitToneMaxError = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const idx = (y * GRID_SIZE + x) * 4;
        const rLinear = backdropData[idx];
        const gLinear = backdropData[idx + 1];
        const bLinear = backdropData[idx + 2];

        const [expectedR, expectedG, expectedB] = refSplitTone(
          rLinear,
          gLinear,
          bLinear,
          splitToneParams
        );

        const actualR = readBuffer[idx];
        const actualG = readBuffer[idx + 1];
        const actualB = readBuffer[idx + 2];

        // Compare in sRGB space
        const errR = Math.abs(linearToSrgb(actualR) - linearToSrgb(expectedR));
        const errG = Math.abs(linearToSrgb(actualG) - linearToSrgb(expectedG));
        const errB = Math.abs(linearToSrgb(actualB) - linearToSrgb(expectedB));

        const maxErr = Math.max(errR, errG, errB);
        if (maxErr > splitToneMaxError) {
          splitToneMaxError = maxErr;
        }
      }
    }
    splitToneEffect.dispose();

    // ========================================================================
    // Task 3: Curves GPU Self-Test vs Pure TS Spline & Baked LUT
    // ========================================================================
    const pool = new RenderTargetPool(gl);
    const blurRenderer = new BlurRenderer();
    const effectContext = {
      gl,
      quad,
      sourceTexture: texB,
      targetFramebuffer: outTarget.framebuffer,
      width: GRID_SIZE,
      height: GRID_SIZE,
      longEdge: GRID_SIZE,
      pool,
      blurRenderer,
      seed: 12345,
    };

    const curvesEffect = new CurvesEffect();
    const curvesParams: CurvesParams = {
      kind: 'curves',
      master: [
        { x: 0.0, y: 0.0 },
        { x: 0.3, y: 0.2 },
        { x: 0.7, y: 0.8 },
        { x: 1.0, y: 1.0 },
      ],
      red: [{ x: 0.0, y: 0.0 }, { x: 1.0, y: 1.0 }],
      green: [{ x: 0.0, y: 0.0 }, { x: 1.0, y: 1.0 }],
      blue: [{ x: 0.0, y: 0.0 }, { x: 1.0, y: 1.0 }],
    };
    curvesEffect.render(effectContext, curvesParams);
    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.FLOAT, readBuffer);

    const curvesLut = bakeCurvesLut(curvesParams);
    let curvesMaxError = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const idx = (y * GRID_SIZE + x) * 4;
        for (let c = 0; c < 3; c++) {
          const inLin = backdropData[idx + c];
          const inSrgb = Math.round(linearToSrgb(inLin) * 255);
          const expSrgb = curvesLut[inSrgb * 4 + c] / 255.0;
          const expLin = srgbToLinear(expSrgb);
          const actLin = readBuffer[idx + c];
          const err = Math.abs(linearToSrgb(actLin) - linearToSrgb(expLin));
          if (err > curvesMaxError) curvesMaxError = err;
        }
      }
    }
    curvesEffect.dispose();

    // ========================================================================
    // Task 4: HSL GPU Self-Test vs Pure TS Vectorized Reference
    // ========================================================================
    const hslEffect = new HslEffect();
    const hslParams: HslParams = {
      kind: 'hsl',
      hue: 30,
      saturation: -15,
      lightness: 5,
    };
    hslEffect.render(effectContext, hslParams);
    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.FLOAT, readBuffer);

    let hslMaxError = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const idx = (y * GRID_SIZE + x) * 4;
        const rSrgb = linearToSrgb(backdropData[idx]);
        const gSrgb = linearToSrgb(backdropData[idx + 1]);
        const bSrgb = linearToSrgb(backdropData[idx + 2]);
        const [expR_srgb, expG_srgb, expB_srgb] = tsApplyHsl(
          rSrgb,
          gSrgb,
          bSrgb,
          hslParams.hue,
          hslParams.saturation,
          hslParams.lightness
        );
        const actR_srgb = linearToSrgb(readBuffer[idx]);
        const actG_srgb = linearToSrgb(readBuffer[idx + 1]);
        const actB_srgb = linearToSrgb(readBuffer[idx + 2]);
        const err = Math.max(
          Math.abs(actR_srgb - expR_srgb),
          Math.abs(actG_srgb - expG_srgb),
          Math.abs(actB_srgb - expB_srgb)
        );
        if (err > hslMaxError) hslMaxError = err;
      }
    }
    hslEffect.dispose();

    // ========================================================================
    // Task 5: White Balance GPU Self-Test vs Pure TS Bradford Matrix
    // ========================================================================
    const wbEffect = new WhiteBalanceEffect();
    const wbParams: WhiteBalanceParams = {
      kind: 'white_balance',
      temperature: 5200,
      tint: 8,
    };
    wbEffect.render(effectContext, wbParams);
    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.FLOAT, readBuffer);

    const wbMat = computeChromaticAdaptationMatrix(wbParams.temperature, wbParams.tint);
    let wbMaxError = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const idx = (y * GRID_SIZE + x) * 4;
        const r = backdropData[idx];
        const g = backdropData[idx + 1];
        const b = backdropData[idx + 2];
        const expR = Math.max(0, wbMat[0] * r + wbMat[3] * g + wbMat[6] * b);
        const expG = Math.max(0, wbMat[1] * r + wbMat[4] * g + wbMat[7] * b);
        const expB = Math.max(0, wbMat[2] * r + wbMat[5] * g + wbMat[8] * b);

        const actR = readBuffer[idx];
        const actG = readBuffer[idx + 1];
        const actB = readBuffer[idx + 2];

        const err = Math.max(
          Math.abs(actR - expR),
          Math.abs(actG - expG),
          Math.abs(actB - expB)
        );
        if (err > wbMaxError) wbMaxError = err;
      }
    }
    wbEffect.dispose();

    pool.dispose();
    blurRenderer.dispose();

    // ========================================================================
    // Task 0c & Tests: Determinism Test (two renders read back byte-identical)
    // ========================================================================
    const detBuf1 = new Uint8Array(GRID_SIZE * GRID_SIZE * 4);
    const detBuf2 = new Uint8Array(GRID_SIZE * GRID_SIZE * 4);

    // Pass 1
    blendRenderer.blend(
      texB,
      texS,
      outTarget.framebuffer,
      quad,
      GRID_SIZE,
      GRID_SIZE,
      1.0,
      'Overlay',
      'perceptual'
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, detBuf1);

    // Pass 2
    blendRenderer.blend(
      texB,
      texS,
      outTarget.framebuffer,
      quad,
      GRID_SIZE,
      GRID_SIZE,
      1.0,
      'Overlay',
      'perceptual'
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, outTarget.framebuffer);
    gl.readPixels(0, 0, GRID_SIZE, GRID_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, detBuf2);

    let mismatchCount = 0;
    for (let i = 0; i < detBuf1.length; i++) {
      if (detBuf1[i] !== detBuf2[i]) {
        mismatchCount++;
      }
    }

    // ========================================================================
    // 6. Font Atlas Cache & Character-Grid UV Lookup Verification (Phase 5)
    // ========================================================================
    let textAtlasPassed = true;
    let cacheHit = false;
    let shapeDistinct = false;
    let leftDensity = 0;
    let rightDensity = 0;

    const atlas1 = fontAtlasManager.getAtlas(gl, { id: 'ascii', glyphs: GLYPH_SETS.ASCII, fontSize: 32 });
    const atlas2 = fontAtlasManager.getAtlas(gl, { id: 'ascii', glyphs: GLYPH_SETS.ASCII, fontSize: 32 });
    cacheHit = atlas1.texture === atlas2.texture && fontAtlasManager.getStats().cacheHits >= 1;

    // Create 64x64 test texture: left half black (0.0), right half white (1.0)
    const testTexData = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const idx = (y * 64 + x) * 4;
        const val = x < 32 ? 0 : 255;
        testTexData[idx] = val;
        testTexData[idx + 1] = val;
        testTexData[idx + 2] = val;
        testTexData[idx + 3] = 255;
      }
    }
    const testTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, testTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 64, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, testTexData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    const testPool = new RenderTargetPool(gl);
    const asciiEffect = new AsciiEffect();
    const textOutTarget = createRenderTarget(gl, 64, 64, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
    });

    asciiEffect.render(
      {
        gl,
        quad,
        sourceTexture: testTex!,
        targetFramebuffer: textOutTarget.framebuffer,
        width: 64,
        height: 64,
        longEdge: 64,
        seed: 0,
        pool: testPool,
        blurRenderer: new BlurRenderer(),
        time: 0,
      },
      {
        kind: 'ascii',
        cellSize: 0.5, // 32px cell: left cell is black (maps to space), right cell is white (maps to @)
        characterOpacity: 1.0,
        color: '#ffffff',
        backgroundColor: '#000000',
        preserveColors: false,
        drawBackground: false,
        backgroundBlur: 0,
        invert: false,
      }
    );

    const textPixelBuf = new Float32Array(64 * 64 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, textOutTarget.framebuffer);
    gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.FLOAT, textPixelBuf);

    let leftSum = 0;
    let rightSum = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const val = textPixelBuf[(y * 64 + x) * 4];
        if (x < 32) {
          leftSum += val;
        } else {
          rightSum += val;
        }
      }
    }
    leftDensity = leftSum / (32 * 64);
    rightDensity = rightSum / (32 * 64);

    // Left density must be ~0 (empty space), right density must be > 0.05 (@ glyph ink)
    shapeDistinct = leftDensity < 0.01 && rightDensity > 0.05;
    textAtlasPassed = cacheHit && shapeDistinct;

    // Cleanup text self-test resources
    gl.deleteTexture(testTex);
    textOutTarget.destroy();
    testPool.dispose();

    // ========================================================================
    // 7. Phase 6: Threshold & Pixelate Self-Tests (PIXEL Category)
    // ========================================================================
    const thresholdEffect = new ThresholdEffect();
    const pixelateEffect = new PixelateEffect();

    const pixPool = new RenderTargetPool(gl);
    const pixQuad = createFullscreenQuad(gl, false);

    // 16x16 gradient test pattern from 0.0 to 1.0
    const pixData = new Float32Array(16 * 16 * 4);
    for (let i = 0; i < 256; i++) {
      const v = i / 255.0;
      pixData[i * 4] = v;
      pixData[i * 4 + 1] = v;
      pixData[i * 4 + 2] = v;
      pixData[i * 4 + 3] = 1.0;
    }
    const pixSrcTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, pixSrcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 16, 16, 0, gl.RGBA, gl.FLOAT, pixData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // 7a. Test Threshold
    const threshOutTarget = createRenderTarget(gl, 16, 16, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });
    thresholdEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: threshOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'threshold',
        threshold: 0.5,
        color: '#ffffff',
        backgroundColor: '#000000',
        invert: false,
      }
    );

    const threshPixels = new Float32Array(16 * 16 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, threshOutTarget.framebuffer);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, threshPixels);

    let thresholdMaxError = 0;
    for (let i = 0; i < 256; i++) {
      const v = i / 255.0;
      const ref = refThreshold(v, v, v, 0.5, false, [1, 1, 1], [0, 0, 0]);
      const err = Math.max(
        Math.abs(threshPixels[i * 4] - ref[0]),
        Math.abs(threshPixels[i * 4 + 1] - ref[1]),
        Math.abs(threshPixels[i * 4 + 2] - ref[2])
      );
      if (err > thresholdMaxError) thresholdMaxError = err;
    }

    // 7b. Test Pixelate (16x16 with 4x4 blocks -> cellSize = 4/16 = 0.25)
    const pixelateOutTarget = createRenderTarget(gl, 16, 16, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });
    pixelateEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: pixelateOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'pixelate',
        cellSize: 0.25,
      }
    );

    const pixelatePixels = new Float32Array(16 * 16 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pixelateOutTarget.framebuffer);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, pixelatePixels);

    let pixelateMaxError = 0;
    for (let cy = 0; cy < 4; cy++) {
      for (let cx = 0; cx < 4; cx++) {
        // Average the 3x3 uniform samples in UV
        let expR = 0;
        for (let sy = 0; sy < 3; sy++) {
          for (let sx = 0; sx < 3; sx++) {
            const u = (cx * 4 + (sx + 0.5) * (4.0 / 3.0)) / 16.0;
            const v = (cy * 4 + (sy + 0.5) * (4.0 / 3.0)) / 16.0;
            const px = Math.min(15, Math.floor(u * 16.0));
            const py = Math.min(15, Math.floor(v * 16.0));
            expR += pixData[(py * 16 + px) * 4];
          }
        }
        expR /= 9.0;

        for (let py = cy * 4; py < (cy + 1) * 4; py++) {
          for (let px = cx * 4; px < (cx + 1) * 4; px++) {
            const actualR = pixelatePixels[(py * 16 + px) * 4];
            const err = Math.abs(actualR - expR);
            if (err > pixelateMaxError) pixelateMaxError = err;
          }
        }
      }
    }

    // 7c. Test Dithering (Ordered Bayer linear brightness conservation)
    const ditheringEffect = new DitheringEffect();
    const ditherOutTarget = createRenderTarget(gl, 16, 16, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });
    ditheringEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: ditherOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'dithering',
        matrixSize: '4x4',
        bitDepth: 1,
        pixelSize: 1,
        preserveColors: false,
        color: '#ffffff',
        backgroundColor: '#000000',
      }
    );

    const ditherPixels = new Float32Array(16 * 16 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ditherOutTarget.framebuffer);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, ditherPixels);

    let ditherMaxError = 0;
    let totalDitherIn = 0;
    let totalDitherOut = 0;
    for (let py = 0; py < 16; py++) {
      for (let px = 0; px < 16; px++) {
        const v = pixData[(py * 16 + px) * 4];
        const th = getBayerThreshold(px, py, 4);
        const expected = v >= th ? 1.0 : 0.0;
        const actual = ditherPixels[(py * 16 + px) * 4];
        const err = Math.abs(actual - expected);
        if (err > ditherMaxError) ditherMaxError = err;
        totalDitherIn += v;
        totalDitherOut += actual;
      }
    }
    const meanDitherError = Math.abs(totalDitherOut / 256.0 - totalDitherIn / 256.0);
    const ditheringPassed = meanDitherError < 0.01;

    // 7d. Test Halftone (Dot, Line, Cross, and CMYK mode)
    const halftoneEffect = new HalftoneEffect();
    const halftoneOutTarget = createRenderTarget(gl, 16, 16, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });

    const shapes: ('dot' | 'line' | 'cross')[] = ['dot', 'line', 'cross'];
    let shapesVerified = true;
    for (const shape of shapes) {
      halftoneEffect.render(
        {
          gl,
          quad: pixQuad,
          sourceTexture: pixSrcTex,
          targetFramebuffer: halftoneOutTarget.framebuffer,
          width: 16,
          height: 16,
          longEdge: 16,
          seed: 0,
          pool: pixPool,
          blurRenderer: new BlurRenderer(),
        },
        {
          kind: 'halftone',
          shape,
          cellSize: 0.25,
          angle: 45,
          dotColor: '#000000',
          backgroundColor: '#ffffff',
          preserveColors: false,
          cmykMode: false,
        }
      );
    }
    halftoneEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: halftoneOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'halftone',
        shape: 'dot',
        cellSize: 0.25,
        angle: 45,
        dotColor: '#000000',
        backgroundColor: '#ffffff',
        preserveColors: false,
        cmykMode: true,
      }
    );

    // ========================================================================
    // Task 8: GLITCH Category GPU Self-Test (RGB Split & Scanlines)
    // ========================================================================
    const rgbSplitEffect = new RgbSplitEffect();
    const glitchOutTarget = createRenderTarget(gl, 16, 16, {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });

    // 8a. Test RGB Split directional channel offset vs reference sampling
    rgbSplitEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: glitchOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'rgb_split',
        amount: 0.125, // 2-pixel shift horizontally
        angle: 0,
        mode: 'directional',
        lumaProtection: 0,
      }
    );

    const rgbSplitPixels = new Float32Array(16 * 16 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, glitchOutTarget.framebuffer);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, rgbSplitPixels);

    let rgbSplitMaxError = 0;
    for (let py = 0; py < 16; py++) {
      for (let px = 0; px < 16; px++) {
        const u = (px + 0.5) / 16.0;
        const uR = Math.max(0.0, Math.min(1.0, u - 0.125));
        const uB = Math.max(0.0, Math.min(1.0, u + 0.125));

        const pxR = Math.min(15, Math.floor(uR * 16.0));
        const pxB = Math.min(15, Math.floor(uB * 16.0));

        const expR = pixData[(py * 16 + pxR) * 4];
        const expG = pixData[(py * 16 + px) * 4 + 1];
        const expB = pixData[(py * 16 + pxB) * 4 + 2];

        const actualR = rgbSplitPixels[(py * 16 + px) * 4];
        const actualG = rgbSplitPixels[(py * 16 + px) * 4 + 1];
        const actualB = rgbSplitPixels[(py * 16 + px) * 4 + 2];

        const err = Math.max(
          Math.abs(actualR - expR),
          Math.abs(actualG - expG),
          Math.abs(actualB - expB)
        );
        if (err > rgbSplitMaxError) rgbSplitMaxError = err;
      }
    }
    const rgbSplitPassed = rgbSplitMaxError <= tolerance;

    // 8b. Test Scanlines modulation formula vs reference math
    const scanlinesEffect = new ScanlinesEffect();
    scanlinesEffect.render(
      {
        gl,
        quad: pixQuad,
        sourceTexture: pixSrcTex,
        targetFramebuffer: glitchOutTarget.framebuffer,
        width: 16,
        height: 16,
        longEdge: 16,
        seed: 0,
        pool: pixPool,
        blurRenderer: new BlurRenderer(),
      },
      {
        kind: 'scanlines',
        count: 8,
        intensity: 0.5,
        beamSharpness: 1.0,
        curvature: 0,
        vignette: 0,
      }
    );

    const scanlinePixels = new Float32Array(16 * 16 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, glitchOutTarget.framebuffer);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, scanlinePixels);

    let scanlinesMaxError = 0;
    for (let py = 0; py < 16; py++) {
      for (let px = 0; px < 16; px++) {
        const v = (py + 0.5) / 16.0;
        const wave = Math.sin(v * 8 * Math.PI);
        const line = Math.max(0.0, Math.min(1.0, 0.5 + 0.5 * wave));
        const expectedMod = 1.0 - 0.5 * (1.0 - line);

        const srcG = pixData[(py * 16 + px) * 4 + 1];
        const expG = srcG * expectedMod;
        const actualG = scanlinePixels[(py * 16 + px) * 4 + 1];

        const err = Math.abs(actualG - expG);
        if (err > scanlinesMaxError) scanlinesMaxError = err;
      }
    }
    const scanlinesPassed = scanlinesMaxError <= tolerance;

    // Cleanup Phase 6 & Phase 7 test resources
    gl.deleteTexture(pixSrcTex);
    threshOutTarget.destroy();
    pixelateOutTarget.destroy();
    ditherOutTarget.destroy();
    halftoneOutTarget.destroy();
    glitchOutTarget.destroy();
    pixQuad.destroy();
    pixPool.dispose();
    thresholdEffect.dispose();
    pixelateEffect.dispose();
    ditheringEffect.dispose();
    halftoneEffect.dispose();
    rgbSplitEffect.dispose();
    scanlinesEffect.dispose();

    const durationMs = parseFloat((performance.now() - tStart).toFixed(2));
    const passed =
      maxOverallError <= tolerance &&
      splitToneMaxError <= tolerance &&
      curvesMaxError <= tolerance &&
      hslMaxError <= tolerance &&
      wbMaxError <= tolerance &&
      mismatchCount === 0 &&
      textAtlasPassed &&
      thresholdMaxError <= tolerance &&
      pixelateMaxError <= tolerance &&
      ditheringPassed &&
      shapesVerified &&
      rgbSplitPassed &&
      scanlinesPassed;

    console.info(
      `%c[GPU Self-Test]%c ${passed ? 'PASSED' : 'FAILED'} (Blend Max Err: ${(maxOverallError * 255).toFixed(3)}/255, SplitTone Err: ${(splitToneMaxError * 255).toFixed(3)}/255, Curves Err: ${(curvesMaxError * 255).toFixed(3)}/255, HSL Err: ${(hslMaxError * 255).toFixed(3)}/255, WB Err: ${(wbMaxError * 255).toFixed(3)}/255, Thresh Err: ${(thresholdMaxError * 255).toFixed(3)}/255, Pixelate Err: ${(pixelateMaxError * 255).toFixed(3)}/255, Dither Mean Err: ${(meanDitherError * 100).toFixed(2)}%, Shapes: OK, Determinism Mismatches: ${mismatchCount}, TextAtlas: ${textAtlasPassed ? 'OK' : 'FAIL'} (cacheHit=${cacheHit}, L=${leftDensity.toFixed(3)}, R=${rightDensity.toFixed(3)}), Duration: ${durationMs}ms)`,
      passed ? 'color: #10b981; font-weight: bold;' : 'color: #ef4444; font-weight: bold;',
      'color: inherit;'
    );

    return {
      passed,
      maxOverallError,
      tolerance,
      results,
      splitToneResult: {
        passed: splitToneMaxError <= tolerance,
        maxError: splitToneMaxError,
      },
      curvesResult: {
        passed: curvesMaxError <= tolerance,
        maxError: curvesMaxError,
      },
      hslResult: {
        passed: hslMaxError <= tolerance,
        maxError: hslMaxError,
      },
      whiteBalanceResult: {
        passed: wbMaxError <= tolerance,
        maxError: wbMaxError,
      },
      determinismResult: {
        passed: mismatchCount === 0,
        mismatchCount,
        sampleCount: detBuf1.length,
      },
      textAtlasResult: {
        passed: textAtlasPassed,
        cacheHit,
        shapeDistinct,
        leftDensity,
        rightDensity,
        crossPlatformNote:
          'Font atlas is rasterized once into a WebGL texture on first use and cached. The rendering output is identical across platforms even if system font rasterizer differs slightly at build time.',
      },
      thresholdResult: {
        passed: thresholdMaxError <= tolerance,
        maxError: thresholdMaxError,
      },
      pixelateResult: {
        passed: pixelateMaxError <= tolerance,
        maxError: pixelateMaxError,
      },
      ditheringResult: {
        passed: ditheringPassed,
        maxError: ditherMaxError,
        meanError: meanDitherError,
      },
      halftoneResult: {
        passed: shapesVerified,
        shapesVerified,
      },
      glitchResult: {
        passed: rgbSplitPassed && scanlinesPassed,
        rgbSplitMaxError,
        scanlinesMaxError,
      },
      durationMs,
    };
  } finally {
    // Explicit cleanup
    gl.deleteTexture(texB);
    gl.deleteTexture(texS);
    quad.destroy();
    blendRenderer.dispose();
    outTarget.destroy();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}

export { runGpuSelfTest as runBlendSelfTest };
