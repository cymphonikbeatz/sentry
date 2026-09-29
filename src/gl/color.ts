/**
 * Standard Color Space Helpers: Exact sRGB <-> Linear Transfer Functions
 */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1.0 / 2.4) - 0.055;
}

export function hexToLinearRgb(hex?: string): [number, number, number] {
  const clean = (hex || '#ffffff').replace('#', '');
  const r = (parseInt(clean.substring(0, 2), 16) || 0) / 255;
  const g = (parseInt(clean.substring(2, 4), 16) || 0) / 255;
  const b = (parseInt(clean.substring(4, 6), 16) || 0) / 255;
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}
