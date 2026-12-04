import { tokens } from './design-tokens';

import { migrateStorageKey } from '../utils/storageMigration';

export const LAYOUT_STORAGE_KEY = 'circe_layout_v1';
export const LEGACY_LAYOUT_STORAGE_KEY = 'sentry_layout_v1';

export interface LayoutState {
  sidebarWidth: number;
  layersWidth: number;
  settingsWidth: number;
  showSidebar: boolean;
  showLayers: boolean;
  showSettings: boolean;
  shortcutsModalSize: {
    width: number;
    height: number;
  };
}

export const DEFAULT_LAYOUT: LayoutState = {
  sidebarWidth: tokens.density.sidebarWidthDefault,
  layersWidth: tokens.density.layersWidthDefault,
  settingsWidth: tokens.density.settingsWidthDefault,
  showSidebar: true,
  showLayers: true,
  showSettings: true,
  shortcutsModalSize: {
    width: 580,
    height: 500,
  },
};

/**
 * Clamps panel width between minimum and maximum bounds,
 * taking window width into account so canvas maintains minimum breathing room.
 */
export function clampPanelWidth(
  width: number,
  windowWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280
): number {
  const min = tokens.density.minPanelWidth;
  // Leave at least 250px for the canvas
  const maxByWindow = Math.max(min, windowWidth - 250);
  const max = Math.min(tokens.density.maxPanelWidth, maxByWindow);

  if (typeof width !== 'number' || isNaN(width)) return min;
  return Math.max(min, Math.min(max, Math.round(width)));
}

/**
 * Clamps modal size within min dimensions and responsive screen percentages.
 */
export function clampModalSize(
  size?: { width?: number; height?: number } | null,
  windowWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280,
  windowHeight: number = typeof window !== 'undefined' ? window.innerHeight : 800
): { width: number; height: number } {
  const minW = 400;
  const maxW = Math.max(minW, Math.floor(windowWidth * 0.95));
  const minH = 320;
  const maxH = Math.max(minH, Math.floor(windowHeight * 0.9));

  const w = typeof size?.width === 'number' && !isNaN(size.width) ? size.width : DEFAULT_LAYOUT.shortcutsModalSize.width;
  const h = typeof size?.height === 'number' && !isNaN(size.height) ? size.height : DEFAULT_LAYOUT.shortcutsModalSize.height;

  return {
    width: Math.max(minW, Math.min(maxW, Math.round(w))),
    height: Math.max(minH, Math.min(maxH, Math.round(h))),
  };
}

/**
 * Loads layout from localStorage, validating schema/types and clamping to current window bounds.
 */
export function loadLayout(
  windowWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280,
  windowHeight: number = typeof window !== 'undefined' ? window.innerHeight : 800
): LayoutState {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_LAYOUT };
    migrateStorageKey(LAYOUT_STORAGE_KEY, LEGACY_LAYOUT_STORAGE_KEY);
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT };

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_LAYOUT };

    const sidebarWidth = clampPanelWidth(
      typeof parsed.sidebarWidth === 'number' ? parsed.sidebarWidth : DEFAULT_LAYOUT.sidebarWidth,
      windowWidth
    );
    const layersWidth = clampPanelWidth(
      typeof parsed.layersWidth === 'number' ? parsed.layersWidth : DEFAULT_LAYOUT.layersWidth,
      windowWidth
    );
    const settingsWidth = clampPanelWidth(
      typeof parsed.settingsWidth === 'number' ? parsed.settingsWidth : DEFAULT_LAYOUT.settingsWidth,
      windowWidth
    );

    const showSidebar = typeof parsed.showSidebar === 'boolean' ? parsed.showSidebar : DEFAULT_LAYOUT.showSidebar;
    const showLayers = typeof parsed.showLayers === 'boolean' ? parsed.showLayers : DEFAULT_LAYOUT.showLayers;
    const showSettings = typeof parsed.showSettings === 'boolean' ? parsed.showSettings : DEFAULT_LAYOUT.showSettings;

    const shortcutsModalSize = clampModalSize(
      parsed.shortcutsModalSize,
      windowWidth,
      windowHeight
    );

    return {
      sidebarWidth,
      layersWidth,
      settingsWidth,
      showSidebar,
      showLayers,
      showSettings,
      shortcutsModalSize,
    };
  } catch (err) {
    console.warn('Failed to load layout from storage:', err);
    return { ...DEFAULT_LAYOUT };
  }
}

/**
 * Saves partial layout state to localStorage, merging with current state.
 */
export function saveLayout(state: Partial<LayoutState>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = loadLayout();
    const next: LayoutState = {
      ...current,
      ...state,
      shortcutsModalSize: state.shortcutsModalSize
        ? clampModalSize(state.shortcutsModalSize)
        : current.shortcutsModalSize,
    };
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(next));
  } catch (err) {
    console.warn('Failed to save layout to storage:', err);
  }
}

/**
 * Clears layout persistence from localStorage.
 */
export function clearLayout(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LAYOUT_STORAGE_KEY);
  } catch (err) {
    console.warn('Failed to clear layout from storage:', err);
  }
}
