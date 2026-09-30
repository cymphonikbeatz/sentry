import { describe, it, expect } from 'vitest';
import {
  computeGridDimensions,
  luminanceToAsciiIndex,
  binaryCodeGlyphIndex,
  hexDumpGlyphIndices,
  computeBrailleMask,
  getBrailleChar,
  emojiGlyphIndex,
  morseCodeGlyphIndex,
  typewriterRevealState,
} from '../text/math';
import { GLYPH_SETS } from '../text/atlas';

describe('Character-Grid Rendering Math (Phase 5)', () => {
  describe('Cell-grid coordinate math', () => {
    it('computes grid dimensions correctly for standard aspect ratios', () => {
      const res = computeGridDimensions(1920, 1080, 16);
      expect(res.effectiveCellSize).toBe(16);
      expect(res.gridX).toBe(120); // 1920 / 16
      expect(res.gridY).toBe(68);  // ceil(1080 / 16) = 67.5 -> 68
    });

    it('enforces minimum cell size of 2px and at least 1 cell', () => {
      const res = computeGridDimensions(1, 1, 0.5);
      expect(res.effectiveCellSize).toBe(2);
      expect(res.gridX).toBe(1);
      expect(res.gridY).toBe(1);
    });

    it('handles non-integer cell size rounding cleanly', () => {
      const res = computeGridDimensions(1000, 1000, 14.4);
      expect(res.effectiveCellSize).toBe(14);
      expect(res.gridX).toBe(Math.ceil(1000 / 14));
      expect(res.gridY).toBe(Math.ceil(1000 / 14));
    });
  });

  describe('ASCII luminance-to-glyph mapping', () => {
    const glyphCount = GLYPH_SETS.ASCII.length; // 10

    it('maps 0.0 luminance to the darkest glyph (index 0 / space)', () => {
      const idx = luminanceToAsciiIndex(0.0, glyphCount, false);
      expect(idx).toBe(0);
      expect(GLYPH_SETS.ASCII[idx]).toBe(' ');
    });

    it('maps 1.0 luminance to the brightest glyph (index 9 / @)', () => {
      const idx = luminanceToAsciiIndex(1.0, glyphCount, false);
      expect(idx).toBe(glyphCount - 1);
      expect(GLYPH_SETS.ASCII[idx]).toBe('@');
    });

    it('maps midtones monotonically across the ramp', () => {
      const idx25 = luminanceToAsciiIndex(0.25, glyphCount, false);
      const idx50 = luminanceToAsciiIndex(0.50, glyphCount, false);
      const idx75 = luminanceToAsciiIndex(0.75, glyphCount, false);
      expect(idx25).toBeLessThan(idx50);
      expect(idx50).toBeLessThan(idx75);
    });

    it('correctly inverts ramp when invert is true', () => {
      const idxDark = luminanceToAsciiIndex(0.0, glyphCount, true);
      const idxLight = luminanceToAsciiIndex(1.0, glyphCount, true);
      expect(idxDark).toBe(glyphCount - 1); // @
      expect(idxLight).toBe(0); // ' '
    });

    it('clamps out-of-range luminance values safely', () => {
      expect(luminanceToAsciiIndex(-0.5, glyphCount)).toBe(0);
      expect(luminanceToAsciiIndex(1.5, glyphCount)).toBe(glyphCount - 1);
    });
  });

  describe('Binary Code visual density mapping', () => {
    it('returns space (index 0) for dark luminance', () => {
      expect(binaryCodeGlyphIndex(0.05, 1.0, 0.5)).toBe(0);
    });

    it('returns 1 for midtone luminance', () => {
      expect(binaryCodeGlyphIndex(0.45, 1.0, 0.8)).toBe(1);
    });

    it('returns 0 (high density) for bright luminance', () => {
      expect(binaryCodeGlyphIndex(0.90, 1.0, 0.5)).toBe(2);
    });

    it('respects density multiplier parameter', () => {
      // With high density, even midtones map to high density glyph
      expect(binaryCodeGlyphIndex(0.40, 2.0, 0.5)).toBe(2);
    });
  });

  describe('Hex Dump nibble extraction', () => {
    it('extracts 0x00 from black (0.0)', () => {
      const { highNibble, lowNibble } = hexDumpGlyphIndices(0.0);
      expect(highNibble).toBe(0x0);
      expect(lowNibble).toBe(0x0);
      expect(GLYPH_SETS.HEX[highNibble] + GLYPH_SETS.HEX[lowNibble]).toBe('00');
    });

    it('extracts 0xFF from white (1.0)', () => {
      const { highNibble, lowNibble } = hexDumpGlyphIndices(1.0);
      expect(highNibble).toBe(0xF);
      expect(lowNibble).toBe(0xF);
      expect(GLYPH_SETS.HEX[highNibble] + GLYPH_SETS.HEX[lowNibble]).toBe('FF');
    });

    it('extracts 0x7F from neutral midtone (~0.5)', () => {
      const { highNibble, lowNibble } = hexDumpGlyphIndices(127 / 255);
      expect(highNibble).toBe(0x7);
      expect(lowNibble).toBe(0xF);
      expect(GLYPH_SETS.HEX[highNibble] + GLYPH_SETS.HEX[lowNibble]).toBe('7F');
    });
  });

  describe('Braille 2x4 sub-cell dot logic', () => {
    it('maps all zero sub-cells to blank Braille pattern U+2800', () => {
      const samples = [0, 0, 0, 0, 0, 0, 0, 0] as const;
      const mask = computeBrailleMask(samples, 0.5, false);
      expect(mask).toBe(0);
      expect(getBrailleChar(mask)).toBe('\u2800'); // Blank Braille pattern
    });

    it('maps all active sub-cells to full 8-dot Braille pattern U+28FF', () => {
      const samples = [1, 1, 1, 1, 1, 1, 1, 1] as const;
      const mask = computeBrailleMask(samples, 0.5, false);
      expect(mask).toBe(255);
      expect(getBrailleChar(mask)).toBe('\u28FF'); // Full 8 dots (⣿)
    });

    it('correctly maps specific dot positions to their standard Unicode bit weights', () => {
      // Dot 1 alone (col 0, row 0): weight = 1
      const dot1 = [1, 0, 0, 0, 0, 0, 0, 0] as const;
      expect(computeBrailleMask(dot1, 0.5, false)).toBe(0x01);
      expect(getBrailleChar(0x01)).toBe('\u2801'); // ⠁

      // Dot 4 alone (col 1, row 0): weight = 8
      const dot4 = [0, 0, 0, 0, 1, 0, 0, 0] as const;
      expect(computeBrailleMask(dot4, 0.5, false)).toBe(0x08);
      expect(getBrailleChar(0x08)).toBe('\u2808'); // ⠈

      // Dot 7 alone (col 0, row 3): weight = 64
      const dot7 = [0, 0, 0, 1, 0, 0, 0, 0] as const;
      expect(computeBrailleMask(dot7, 0.5, false)).toBe(0x40);
      expect(getBrailleChar(0x40)).toBe('\u2840'); // ⡀

      // Dot 8 alone (col 1, row 3): weight = 128
      const dot8 = [0, 0, 0, 0, 0, 0, 0, 1] as const;
      expect(computeBrailleMask(dot8, 0.5, false)).toBe(0x80);
      expect(getBrailleChar(0x80)).toBe('\u2880'); // ⢀
    });

    it('inverts dots properly when invert is true', () => {
      const allDark = [0, 0, 0, 0, 0, 0, 0, 0] as const;
      const maskInverted = computeBrailleMask(allDark, 0.5, true);
      expect(maskInverted).toBe(255);
    });

    it('respects adjustable threshold parameter', () => {
      const sample = [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3] as const;
      // Below default threshold 0.5 -> 0
      expect(computeBrailleMask(sample, 0.5, false)).toBe(0);
      // Above threshold 0.2 -> all active (255)
      expect(computeBrailleMask(sample, 0.2, false)).toBe(255);
    });
  });

  describe('Emoji & Morse Code mappings', () => {
    it('maps emoji luminance monotonically across the curated set', () => {
      const count = GLYPH_SETS.EMOJI.length;
      expect(emojiGlyphIndex(0.0, count)).toBe(0);
      expect(GLYPH_SETS.EMOJI[emojiGlyphIndex(0.0, count)]).toBe('⬛');
      expect(emojiGlyphIndex(1.0, count)).toBe(count - 1);
      expect(GLYPH_SETS.EMOJI[emojiGlyphIndex(1.0, count)]).toBe('⬜');
    });

    it('maps morse code luminance bands cleanly', () => {
      const count = GLYPH_SETS.MORSE.length;
      expect(morseCodeGlyphIndex(0.0, count)).toBe(0);
      expect(morseCodeGlyphIndex(1.0, count)).toBe(count - 1);
    });
  });

  describe('Typewriter progressive reveal calculation', () => {
    const totalCells = 100;

    it('shows nothing before progress begins (progress = 0.0)', () => {
      const cell0 = typewriterRevealState(0, totalCells, 0.0);
      expect(cell0.revealed).toBe(false);
      expect(cell0.isCursor).toBe(true);

      const cell1 = typewriterRevealState(1, totalCells, 0.0);
      expect(cell1.revealed).toBe(false);
      expect(cell1.isCursor).toBe(false);
    });

    it('reveals cells up to progress threshold', () => {
      // At 50% progress, 50 cells are revealed
      const cell49 = typewriterRevealState(49, totalCells, 0.5);
      expect(cell49.revealed).toBe(true);

      const cell50 = typewriterRevealState(50, totalCells, 0.5);
      expect(cell50.revealed).toBe(false);
      expect(cell50.isCursor).toBe(true);

      const cell51 = typewriterRevealState(51, totalCells, 0.5);
      expect(cell51.revealed).toBe(false);
      expect(cell51.isCursor).toBe(false);
    });

    it('reveals all cells at progress = 1.0', () => {
      const lastCell = typewriterRevealState(99, totalCells, 1.0);
      expect(lastCell.revealed).toBe(true);
    });
  });
});
