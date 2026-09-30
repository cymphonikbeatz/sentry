/**
 * Sentry Character-Grid Mathematical Utilities (Phase 5)
 *
 * Pure, GL-independent calculation and mapping functions for character-grid effects:
 * - Luminance-to-glyph mappings
 * - 2x4 sub-cell Braille bitmask generation
 * - Hex dump nibble extraction
 * - Binary visual density mapping
 * - Cell grid dimension and coordinate math
 * - Typewriter progressive reveal calculation
 */

export interface GridDimensions {
  readonly gridX: number;
  readonly gridY: number;
  readonly effectiveCellSize: number;
}

/**
 * Computes grid cell count given image dimensions and cell size in pixels.
 * Clamps cell size to a minimum of 2px and ensures at least 1 cell.
 */
export function computeGridDimensions(
  width: number,
  height: number,
  cellSizePixels: number
): GridDimensions {
  const effectiveCellSize = Math.max(2, Math.round(cellSizePixels));
  const gridX = Math.max(1, Math.ceil(width / effectiveCellSize));
  const gridY = Math.max(1, Math.ceil(height / effectiveCellSize));
  return { gridX, gridY, effectiveCellSize };
}

/**
 * Maps linear or perceptual luminance [0..1] to an ASCII glyph index.
 */
export function luminanceToAsciiIndex(
  luminance: number,
  glyphCount: number,
  invert: boolean = false
): number {
  if (glyphCount <= 0) return 0;
  const clamped = Math.max(0.0, Math.min(1.0, luminance));
  const l = invert ? 1.0 - clamped : clamped;
  return Math.min(glyphCount - 1, Math.floor(l * glyphCount));
}

/**
 * Maps luminance to Binary Code glyph index (0 = space, 1 = '1', 2 = '0' or density ramp).
 * Uses visual density bias and dither value [0..1].
 */
export function binaryCodeGlyphIndex(
  luminance: number,
  density: number = 1.0,
  dither: number = 0.5
): number {
  const scaled = Math.max(0.0, Math.min(1.0, luminance * density));
  if (scaled < 0.22) {
    return 0; // Space / empty
  } else if (scaled < 0.65) {
    // Thinner glyph '1' with dither
    return dither > 0.35 ? 1 : 0;
  } else {
    // Denser glyph '0' with dither
    return dither > 0.15 ? 2 : 1;
  }
}

/**
 * Extracts high and low hex nibbles (0..15) from a luminance value.
 */
export function hexDumpGlyphIndices(luminance: number): { highNibble: number; lowNibble: number } {
  const byteVal = Math.max(0, Math.min(255, Math.floor(luminance * 255)));
  const highNibble = (byteVal >> 4) & 0x0f;
  const lowNibble = byteVal & 0x0f;
  return { highNibble, lowNibble };
}

/**
 * Computes 8-bit Braille Unicode mask from 8 sub-cell sample luminance values.
 * Standard Unicode Braille 8-dot layout (U+2800..U+28FF):
 * Col 0:
 *   Row 0: Dot 1 (bit 0 = 0x01)
 *   Row 1: Dot 2 (bit 1 = 0x02)
 *   Row 2: Dot 3 (bit 2 = 0x04)
 *   Row 3: Dot 7 (bit 6 = 0x40)
 * Col 1:
 *   Row 0: Dot 4 (bit 3 = 0x08)
 *   Row 1: Dot 5 (bit 4 = 0x10)
 *   Row 2: Dot 6 (bit 5 = 0x20)
 *   Row 3: Dot 8 (bit 7 = 0x80)
 *
 * Samples array order: [col0_row0, col0_row1, col0_row2, col0_row3, col1_row0, col1_row1, col1_row2, col1_row3]
 */
export function computeBrailleMask(
  samples: readonly number[],
  threshold: number = 0.5,
  invert: boolean = false
): number {
  if (samples.length < 8) return 0;
  const bitWeights = [0x01, 0x02, 0x04, 0x40, 0x08, 0x10, 0x20, 0x80];
  let mask = 0;
  for (let i = 0; i < 8; i++) {
    const lum = samples[i];
    const isRaised = invert ? lum < threshold : lum >= threshold;
    if (isRaised) {
      mask |= bitWeights[i];
    }
  }
  return mask & 0xff;
}

/**
 * Returns the Unicode Braille character for an 8-bit pattern mask.
 */
export function getBrailleChar(mask: number): string {
  return String.fromCharCode(0x2800 + (mask & 0xff));
}

/**
 * Maps luminance to Emoji glyph index in a curated luminance-ordered set.
 */
export function emojiGlyphIndex(luminance: number, glyphCount: number): number {
  if (glyphCount <= 0) return 0;
  const clamped = Math.max(0.0, Math.min(1.0, luminance));
  return Math.min(glyphCount - 1, Math.floor(clamped * glyphCount));
}

/**
 * Maps luminance to Morse Code glyph band index.
 */
export function morseCodeGlyphIndex(luminance: number, glyphCount: number): number {
  if (glyphCount <= 0) return 0;
  const clamped = Math.max(0.0, Math.min(1.0, luminance));
  return Math.min(glyphCount - 1, Math.floor(clamped * glyphCount));
}

/**
 * Computes progressive reveal state for typewriter effect.
 */
export function typewriterRevealState(
  cellLinearIndex: number,
  totalCells: number,
  progress: number
): { revealed: boolean; isCursor: boolean } {
  const revealCount = progress * totalCells;
  if (cellLinearIndex < revealCount) {
    return { revealed: true, isCursor: false };
  } else if (cellLinearIndex < revealCount + 1.0) {
    return { revealed: false, isCursor: true };
  }
  return { revealed: false, isCursor: false };
}
