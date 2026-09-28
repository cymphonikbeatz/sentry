/**
 * Sentry WebGL2 GPU Self-Test Suite (Phase 2)
 *
 * Renders a gradient x gradient grid through each blend mode on the GPU,
 * reads pixels back with gl.readPixels, compares against pure TypeScript reference
 * implementations of the blend functions and sRGB transfer functions, and reports max error.
 * Target: Max error <= 1/255 (~0.00392).
 */

import { BlendMode } from '../layers/types';
import { BlendRenderer } from './blend';
import { createRenderTarget } from './framebuffer';
import { createFullscreenQuad } from './quad';
import { srgbToLinear, linearToSrgb } from '../effects/registry';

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
  } finally {
    // Explicit cleanup
    gl.deleteTexture(texB);
    gl.deleteTexture(texS);
    quad.destroy();
    blendRenderer.dispose();
    outTarget.destroy();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const durationMs = parseFloat((performance.now() - tStart).toFixed(2));
  const passed = maxOverallError <= tolerance;

  console.info(
    `%c[GPU Self-Test]%c ${passed ? 'PASSED' : 'FAILED'} (Max Error: ${(maxOverallError * 255).toFixed(3)}/255, Tolerance: 1/255, Duration: ${durationMs}ms)`,
    passed ? 'color: #10b981; font-weight: bold;' : 'color: #ef4444; font-weight: bold;',
    'color: inherit;'
  );

  return {
    passed,
    maxOverallError,
    tolerance,
    results,
    durationMs,
  };
}

export { runGpuSelfTest as runBlendSelfTest };
