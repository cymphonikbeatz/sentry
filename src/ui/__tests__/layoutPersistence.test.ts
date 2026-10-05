import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  LAYOUT_STORAGE_KEY,
  DEFAULT_LAYOUT,
  loadLayout,
  saveLayout,
  clearLayout,
  clampPanelWidth,
  clampModalSize,
} from '../layoutPersistence';
import { tokens } from '../design-tokens';

describe('Layout Persistence (Item B)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('returns DEFAULT_LAYOUT when localStorage is empty', () => {
    const layout = loadLayout();
    expect(layout).toEqual(DEFAULT_LAYOUT);
  });

  it('persists layout under versioned key sentry_layout_v1 and reloads correctly', () => {
    saveLayout({
      sidebarWidth: 320,
      layersWidth: 280,
      settingsWidth: 300,
      showSidebar: false,
      showLayers: true,
      showSettings: false,
      shortcutsModalSize: { width: 640, height: 520 },
    });

    const stored = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || '{}');
    expect(stored.sidebarWidth).toBe(320);
    expect(stored.showSidebar).toBe(false);
    expect(stored.shortcutsModalSize.width).toBe(640);

    const reloaded = loadLayout();
    expect(reloaded.sidebarWidth).toBe(320);
    expect(reloaded.layersWidth).toBe(280);
    expect(reloaded.settingsWidth).toBe(300);
    expect(reloaded.showSidebar).toBe(false);
    expect(reloaded.showLayers).toBe(true);
    expect(reloaded.showSettings).toBe(false);
    expect(reloaded.shortcutsModalSize).toEqual({ width: 640, height: 520 });
  });

  it('clamps panel widths to min and max boundaries on load', () => {
    // Save out-of-bounds values
    localStorage.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        sidebarWidth: 50, // below minPanelWidth (180)
        layersWidth: 9999, // above maxPanelWidth (460)
        settingsWidth: 300,
      })
    );

    const layout = loadLayout(1920, 1080);
    expect(layout.sidebarWidth).toBe(tokens.density.minPanelWidth);
    expect(layout.layersWidth).toBe(tokens.density.maxPanelWidth);
    expect(layout.settingsWidth).toBe(300);
  });

  it('clamps panel widths responsively when window is narrow', () => {
    // On a 600px window, max panel width must leave at least 250px for canvas
    const clamped = clampPanelWidth(450, 600);
    expect(clamped).toBe(350);
  });

  it('handles corrupted JSON or invalid data types safely without throwing', () => {
    // Corrupted JSON
    localStorage.setItem(LAYOUT_STORAGE_KEY, 'invalid json {[');
    expect(() => loadLayout()).not.toThrow();
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);

    // Invalid property types (strings instead of numbers/booleans)
    localStorage.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        sidebarWidth: 'huge',
        showSidebar: 'yes',
        layersWidth: null,
        shortcutsModalSize: 'not-an-object',
      })
    );
    const safeLayout = loadLayout();
    expect(safeLayout.sidebarWidth).toBe(DEFAULT_LAYOUT.sidebarWidth); // falls back to default
    expect(safeLayout.showSidebar).toBe(DEFAULT_LAYOUT.showSidebar);
    expect(safeLayout.layersWidth).toBe(DEFAULT_LAYOUT.layersWidth);
    expect(safeLayout.shortcutsModalSize).toEqual(DEFAULT_LAYOUT.shortcutsModalSize);
  });

  it('clamps shortcuts modal dimensions within bounds', () => {
    const tooSmall = clampModalSize({ width: 100, height: 100 }, 1280, 800);
    expect(tooSmall.width).toBe(400); // min width
    expect(tooSmall.height).toBe(320); // min height

    const tooBig = clampModalSize({ width: 5000, height: 5000 }, 1000, 600);
    expect(tooBig.width).toBeLessThanOrEqual(Math.floor(1000 * 0.95));
    expect(tooBig.height).toBeLessThanOrEqual(Math.floor(600 * 0.9));
  });

  it('clears layout persistence when clearLayout is called', () => {
    saveLayout({ sidebarWidth: 350 });
    expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).not.toBeNull();

    clearLayout();
    expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBeNull();
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
  });

  it('catches and handles localStorage errors (e.g., quota exceeded or blocked)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(() => saveLayout({ sidebarWidth: 300 })).not.toThrow();
  });
});
