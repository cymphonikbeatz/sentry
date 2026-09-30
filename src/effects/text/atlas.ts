/**
 * Sentry Font Atlas Subsystem (Phase 5)
 *
 * Renders configurable glyph sets to offscreen canvases and packs them into
 * single WebGL2 textures with UV-lookup tables.
 *
 * Caches atlas textures per glyph-set + font-size combination to prevent rebuilds.
 * Provides diagnostics for cache hits and cross-platform rasterization verification.
 */

export interface FontAtlasConfig {
  readonly id: string;
  readonly glyphs: readonly string[];
  readonly fontSize?: number; // Default 32px
  readonly fontFamily?: string;
  readonly isEmoji?: boolean;
}

export interface FontAtlasTexture {
  readonly id: string;
  readonly key: string;
  readonly texture: WebGLTexture;
  readonly glyphCount: number;
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly height: number;
  readonly glyphWidth: number;
  readonly glyphHeight: number;
  readonly isEmoji: boolean;
}

export interface FontAtlasStats {
  readonly cachedCount: number;
  readonly cacheHits: number;
  readonly cacheMisses: number;
}

// Built-in standard glyph sets for Phase 5 effects
export const GLYPH_SETS = {
  // ASCII classic ramp (darkest/sparse to lightest/dense)
  ASCII: [' ', '.', ':', '-', '=', '+', '*', '#', '%', '@'] as const,

  // Binary visual density ordered: ' ' (0% ink), '1' (thin ink), '0' (dense ink)
  BINARY: [' ', '1', '0'] as const,

  // Hexadecimal digits
  HEX: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F'] as const,

  // Braille patterns 0x2800 to 0x28FF (all 256 patterns)
  BRAILLE: Array.from({ length: 256 }, (_, i) => String.fromCharCode(0x2800 + i)),

  // Curated standard unbranded Unicode emoji strictly ordered by measured visual luminance
  EMOJI: ['⬛', '🌑', '🌘', '🌗', '⭐', '🌖', '🌕', '🟡', '⚪', '⬜'] as const,

  // Morse code dot/dash symbol combinations
  MORSE: [' ', '.', '..', '.-', '-.', '--', '---', '==='] as const,

  // Matrix Rain: Half-width Katakana + digits + operators
  MATRIX: [
    'ｦ', 'ｱ', 'ｳ', 'ｴ', 'ｵ', 'ｶ', 'ｷ', 'ｹ', 'ｺ', 'ｻ', 'ｼ', 'ｽ', 'ｾ', 'ｿ',
    'ﾀ', 'ﾂ', 'ﾃ', 'ﾅ', 'ﾆ', 'ﾇ', 'ﾈ', 'ﾊ', 'ﾋ', 'ﾎ', 'ﾏ', 'ﾐ', 'ﾑ', 'ﾒ',
    'ﾓ', 'ﾔ', 'ﾕ', 'ﾗ', 'ﾘ', 'ﾜ', '0', '1', '2', '3', '4', '5', '6', '7',
    '8', '9', ':', '.', '*', '+', '=', '-',
  ] as const,

  // Typewriter: ASCII ramp + reveal cursor block
  TYPEWRITER: [' ', '.', ':', '-', '=', '+', '*', '#', '%', '@', '_'] as const,
};

export class FontAtlasManager {
  private cache = new Map<string, FontAtlasTexture>();
  private hits = 0;
  private misses = 0;
  private gl: WebGL2RenderingContext | null = null;

  getStats(): FontAtlasStats {
    return {
      cachedCount: this.cache.size,
      cacheHits: this.hits,
      cacheMisses: this.misses,
    };
  }

  /**
   * Retrieves or builds an atlas texture for the given glyph set configuration.
   */
  getAtlas(gl: WebGL2RenderingContext, config: FontAtlasConfig): FontAtlasTexture {
    if (this.gl !== gl) {
      // GL context changed or restored
      this.dispose();
      this.gl = gl;
    }

    const fontSize = config.fontSize || 32;
    const isEmoji = !!config.isEmoji;
    const fontFamily =
      config.fontFamily ||
      (isEmoji
        ? `'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`
        : config.id === 'braille'
        ? `'Apple Braille', 'Segoe UI Symbol', 'Noto Sans Symbols', monospace`
        : `'Courier New', 'Consolas', 'Menlo', monospace`);

    const key = `${config.id}:${fontSize}:${fontFamily}`;
    const cached = this.cache.get(key);
    if (cached) {
      this.hits++;
      return cached;
    }

    this.misses++;
    const atlas = this.buildAtlas(gl, config.id, key, config.glyphs, fontSize, fontFamily, isEmoji);
    this.cache.set(key, atlas);
    console.debug(`[FontAtlasManager] Built atlas for "${key}" (${atlas.width}x${atlas.height}, ${atlas.glyphCount} glyphs)`);
    return atlas;
  }

  private buildAtlas(
    gl: WebGL2RenderingContext,
    id: string,
    key: string,
    glyphs: readonly string[],
    fontSize: number,
    fontFamily: string,
    isEmoji: boolean
  ): FontAtlasTexture {
    const glyphCount = glyphs.length;

    // Determine grid columns and rows
    let cols = 16;
    if (glyphCount <= 4) {
      cols = glyphCount;
    } else if (glyphCount <= 16) {
      cols = glyphCount;
    } else if (glyphCount <= 64) {
      cols = 8;
    } else {
      cols = 16;
    }
    const rows = Math.ceil(glyphCount / cols);

    // Compute square cell dimensions with margins to avoid linear filtering bleed
    const glyphSize = Math.ceil(fontSize * 1.25);
    const glyphWidth = glyphSize;
    const glyphHeight = glyphSize;

    const width = cols * glyphWidth;
    const height = rows * glyphHeight;

    // Rasterize glyphs into offscreen canvas
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context for font atlas');
    }

    ctx.clearRect(0, 0, width, height);

    if (id === 'braille') {
      // Deterministic, crisp filled circular dots for all 256 Braille patterns (U+2800..U+28FF)
      // Independent of OS/font variations (prevents faint/empty outline dots on macOS)
      ctx.fillStyle = '#ffffff';
      const dotRadius = Math.max(2.0, Math.round(fontSize * 0.085));
      const colOffsets = [glyphWidth * 0.32, glyphWidth * 0.68];
      const rowOffsets = [glyphHeight * 0.18, glyphHeight * 0.39, glyphHeight * 0.60, glyphHeight * 0.81];

      // Standard Unicode Braille bit weights:
      // Col 0: row 0 (bit 0=1), row 1 (bit 1=2), row 2 (bit 2=4), row 3 (bit 6=64)
      // Col 1: row 0 (bit 3=8), row 1 (bit 4=16), row 2 (bit 5=32), row 3 (bit 7=128)
      const weights0 = [1, 2, 4, 64];
      const weights1 = [8, 16, 32, 128];

      for (let i = 0; i < 256; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cellX = col * glyphWidth;
        const cellY = row * glyphHeight;

        for (let r = 0; r < 4; r++) {
          if (i & weights0[r]) {
            ctx.beginPath();
            ctx.arc(cellX + colOffsets[0], cellY + rowOffsets[r], dotRadius, 0, Math.PI * 2);
            ctx.fill();
          }
          if (i & weights1[r]) {
            ctx.beginPath();
            ctx.arc(cellX + colOffsets[1], cellY + rowOffsets[r], dotRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    } else {
      ctx.font = `${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (!isEmoji) {
        ctx.fillStyle = '#ffffff';
      }

      for (let i = 0; i < glyphCount; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = col * glyphWidth + glyphWidth / 2;
        const cy = row * glyphHeight + glyphHeight / 2;
        ctx.fillText(glyphs[i], cx, cy);
      }
    }

    // Upload to WebGL2 texture
    const texture = gl.createTexture();
    if (!texture) {
      throw new Error('Failed to create WebGL texture for font atlas');
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // Standard texture orientation
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      canvas
    );

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return {
      id,
      key,
      texture,
      glyphCount,
      cols,
      rows,
      width,
      height,
      glyphWidth,
      glyphHeight,
      isEmoji,
    };
  }

  dispose(): void {
    if (this.gl) {
      for (const entry of this.cache.values()) {
        try {
          this.gl.deleteTexture(entry.texture);
        } catch {}
      }
    }
    this.cache.clear();
    this.gl = null;
  }
}

// Global font atlas manager singleton
export const fontAtlasManager = new FontAtlasManager();
