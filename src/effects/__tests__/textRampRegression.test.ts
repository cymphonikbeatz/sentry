/**
 * Phase 5 Carry-Over Regression Test Suite (Audit Item 9)
 *
 * 9(a) 16-step gray ramp non-decreasing glyph-ramp index test across all TEXT effects
 *     (ASCII, Binary, Hex, Braille dot density, Emoji, Morse, Typewriter).
 * 9(c) TEXT cell/font size in source pixels and preview-vs-export parity check.
 */

import { describe, it, expect } from 'vitest';
import {
  luminanceToAsciiIndex,
  binaryCodeGlyphIndex,
  hexDumpGlyphIndices,
  computeBrailleMask,
  emojiGlyphIndex,
  morseCodeGlyphIndex,
  computeGridDimensions,
} from '../text/math';
import { GLYPH_SETS } from '../text/atlas';

function popcount(n: number): number {
  let count = 0;
  let v = n;
  while (v > 0) {
    count += v & 1;
    v >>= 1;
  }
  return count;
}

describe('Phase 5 Carry-Over: 16-Step Gray Ramp & Parity Tests', () => {
  // 16-step linear luminance ramp from 0.0 to 1.0 inclusive
  const steps16 = Array.from({ length: 16 }, (_, i) => i / 15.0);

  it('9(a) ASCII effect: 16-step ramp produces non-decreasing glyph indices', () => {
    const glyphCount = GLYPH_SETS.ASCII.length;
    let prevIdx = -1;
    for (const lum of steps16) {
      const idx = luminanceToAsciiIndex(lum, glyphCount, false);
      expect(idx).toBeGreaterThanOrEqual(prevIdx);
      expect(idx).toBeLessThan(glyphCount);
      prevIdx = idx;
    }
  });

  it('9(a) Binary Code effect: 16-step ramp produces non-decreasing visual density', () => {
    let prevIdx = -1;
    for (const lum of steps16) {
      const idx = binaryCodeGlyphIndex(lum, 1.0, 0.5);
      expect(idx).toBeGreaterThanOrEqual(prevIdx);
      prevIdx = idx;
    }
  });

  it('9(a) Hex Dump effect: 16-step ramp produces non-decreasing byte value', () => {
    let prevByte = -1;
    for (const lum of steps16) {
      const { highNibble, lowNibble } = hexDumpGlyphIndices(lum);
      const byteVal = (highNibble << 4) | lowNibble;
      expect(byteVal).toBeGreaterThanOrEqual(prevByte);
      prevByte = byteVal;
    }
  });

  it('9(a) Braille effect: 16-step ramp produces non-decreasing active dot density', () => {
    // Variable threshold test across the ramp:
    // With 8 sub-cell samples at uniform luminance `lum`, as `lum` passes threshold 0.5,
    // all dots raise from 0 to 8 dots.
    let prevDotCount = -1;
    for (const lum of steps16) {
      const mask = computeBrailleMask(new Array(8).fill(lum), 0.5, false);
      const dotCount = popcount(mask);
      expect(dotCount).toBeGreaterThanOrEqual(prevDotCount);
      prevDotCount = dotCount;
    }
  });

  it('9(a) Emoji effect: 16-step ramp produces non-decreasing emoji ramp indices', () => {
    const glyphCount = GLYPH_SETS.EMOJI.length;
    let prevIdx = -1;
    for (const lum of steps16) {
      const idx = emojiGlyphIndex(lum, glyphCount);
      expect(idx).toBeGreaterThanOrEqual(prevIdx);
      expect(idx).toBeLessThan(glyphCount);
      prevIdx = idx;
    }
  });

  it('9(a) Morse Code effect: 16-step ramp produces non-decreasing symbol density indices', () => {
    const glyphCount = GLYPH_SETS.MORSE.length;
    let prevIdx = -1;
    for (const lum of steps16) {
      const idx = morseCodeGlyphIndex(lum, glyphCount);
      expect(idx).toBeGreaterThanOrEqual(prevIdx);
      expect(idx).toBeLessThan(glyphCount);
      prevIdx = idx;
    }
  });

  it('9(a) Typewriter effect: 16-step ramp produces non-decreasing ASCII glyph indices', () => {
    const glyphCount = GLYPH_SETS.TYPEWRITER.length - 1; // exclude cursor
    let prevIdx = -1;
    for (const lum of steps16) {
      const idx = luminanceToAsciiIndex(lum, glyphCount, false);
      expect(idx).toBeGreaterThanOrEqual(prevIdx);
      prevIdx = idx;
    }
  });

  it('9(c) TEXT cell size anchors to source image coordinates (preview-vs-export parity)', () => {
    const normalizedCellSize = 0.02; // 2% of long edge

    // Interactive proxy resolution: 1000 x 750
    const proxyLongEdge = 1000;
    const proxyCellPx = Math.round(normalizedCellSize * proxyLongEdge);
    const proxyGrid = computeGridDimensions(1000, 750, proxyCellPx);

    // Full export resolution: 4000 x 3000 (4x higher)
    const exportLongEdge = 4000;
    const exportCellPx = Math.round(normalizedCellSize * exportLongEdge);
    const exportGrid = computeGridDimensions(4000, 3000, exportCellPx);

    // Grid dimension parity: identical column and row cell counts
    expect(exportGrid.gridX).toBe(proxyGrid.gridX);
    expect(exportGrid.gridY).toBe(proxyGrid.gridY);

    // Normalized relative cell size parity
    const proxyNormCell = proxyGrid.effectiveCellSize / proxyLongEdge;
    const exportNormCell = exportGrid.effectiveCellSize / exportLongEdge;
    expect(Math.abs(proxyNormCell - exportNormCell)).toBeLessThan(0.001);
  });
});
