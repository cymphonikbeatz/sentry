/**
 * Sentry WebGL2 GPU Self-Test Suite (Phase 2)
 *
 * Renders a gradient x gradient grid through each blend mode on the GPU,
 * reads pixels back with gl.readPixels, compares against pure TypeScript reference
 * implementations of the blend functions and sRGB transfer functions, and reports max error.
 * Target: Max error <= 1/255 (~0.00392).
 */

import { BlendMode, SplitToneParams } from '../layers/types';
import { BlendRenderer } from './blend';
import { createRenderTarget } from './framebuffer';
import { createFullscreenQuad } from './quad';
import { srgbToLinear, linearToSrgb } from '../effects/registry';
import { SplitToneEffect } from '../effects/tone/splitTone';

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
  determinismResult: {
    passed: boolean;
    mismatchCount: number;
    sampleCount: number;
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

    const durationMs = parseFloat((performance.now() - tStart).toFixed(2));
    const passed =
      maxOverallError <= tolerance &&
      splitToneMaxError <= tolerance &&
      mismatchCount === 0;

    console.info(
      `%c[GPU Self-Test]%c ${passed ? 'PASSED' : 'FAILED'} (Blend Max Err: ${(maxOverallError * 255).toFixed(3)}/255, SplitTone Err: ${(splitToneMaxError * 255).toFixed(3)}/255, Determinism Mismatches: ${mismatchCount}, Duration: ${durationMs}ms)`,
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
      determinismResult: {
        passed: mismatchCount === 0,
        mismatchCount,
        sampleCount: detBuf1.length,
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
