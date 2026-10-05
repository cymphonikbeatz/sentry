import { SliderParamSchema } from '../effects/registry';

/**
 * Accurately formats parameter slider values for display in the inspector.
 * Ensures values display as readable percentages or physical units (EV),
 * rather than confusing raw normalized fractions (like 0.028).
 */
export function formatSliderDisplayValue(param: SliderParamSchema, value: number): string {
  // Physical Exposure EV
  if (param.unit === 'EV' || param.key === 'ev') { // shortcut-allow: SliderParamSchema key property check (not keyboard event)
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)} EV`;
  }

  // Explicit percent unit
  if (param.unit === '%') {
    if (param.max <= 1.0) {
      return `${Math.round(value * 100)}%`;
    }
    return `${Math.round(value)}%`;
  }

  // Intensity / strength multipliers (e.g. 0.0 to 2.0)
  if (param.key === 'intensity' || param.key === 'strength') { // shortcut-allow: SliderParamSchema key property check (not keyboard event)
    return `${Math.round(value * 100)}%`;
  }

  // Spatial parameters (normalized to long edge, e.g. 0.001 to 0.15)
  // Displayed as percentage of image dimension (e.g. 2.2% or 0.22%)
  if (param.isSpatial) {
    const pct = value * 100;
    return pct < 1.0 ? `${pct.toFixed(2)}%` : `${pct.toFixed(1)}%`;
  }

  // Normalized 0..1 fractional parameters (threshold, softKnee, mix, amount, feather, fade, luminanceResponse, strengths)
  if (param.min >= 0 && param.max <= 1.0) {
    return `${Math.round(value * 100)}%`;
  }

  // Radius size in vignette (0.1 to 1.5)
  if (param.key === 'size' && param.max <= 2.0) { // shortcut-allow: SliderParamSchema key property check (not keyboard event)
    return `${Math.round(value * 100)}%`;
  }

  // Fallback with unit or 2 decimal places
  if (param.unit) {
    return `${value.toFixed(2)} ${param.unit}`;
  }
  return value.toFixed(2);
}
