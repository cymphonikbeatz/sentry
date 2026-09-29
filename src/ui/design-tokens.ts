/**
 * Sentry Unified Design Tokens
 * Single source of truth for UI typography, colors, border-radii, elevation, and density.
 * Inspired by professional creative desktop suites (Photoshop, DaVinci Resolve).
 */

export const tokens = {
  colors: {
    bgCanvas: '#090d13',
    bgPanel: '#0f141c',
    bgPanelSubtle: '#0c1017',
    bgHeader: '#0e131b',
    bgControl: '#141a24',
    bgControlHover: '#1a2330',
    bgControlActive: '#222d3d',
    bgSelected: '#1c2838',

    borderColor: '#1e2837',
    borderSubtle: '#151c27',
    borderElevated: '#2d3b4f',
    borderFocus: '#ff8a4c',

    textPrimary: '#edf2f7',
    textSecondary: '#8a99ad',
    textMuted: '#58677a',

    accent: '#ff8a4c',
    accentHover: '#ffa16b',
    accentDim: 'rgba(255, 138, 76, 0.12)',

    danger: '#ef4444',
    dangerHover: '#f87171',
    dangerDim: 'rgba(239, 68, 68, 0.15)',
  },

  radius: {
    none: '0px',
    sm: '4px', // small controls: buttons, inputs, selects, sliders, chips
    lg: '8px', // panels, containers, modals
  },

  typography: {
    fontSans: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    sizeXs: '11px',
    sizeSm: '12px',
    sizeMd: '13px',
    sizeLg: '14px',
    sizeXl: '16px',
  },

  density: {
    menuBarHeight: 28,
    topBarHeight: 40,
    layerRowHeight: 30,
    controlHeightSm: 22,
    controlHeightMd: 26,
    sidebarWidthDefault: 230,
    layersWidthDefault: 260,
    settingsWidthDefault: 280,
    minPanelWidth: 180,
    maxPanelWidth: 460,
  },
} as const;

export type DesignTokens = typeof tokens;
