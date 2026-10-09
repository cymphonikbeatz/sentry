import React from 'react';
import { CurvesSettings } from '../effects/tone/CurvesSettings';
import { VignetteSettings } from '../effects/light/VignetteSettings';

/**
 * Registry of bespoke interactive UI widgets for effects that require
 * custom editors beyond declarative ParamSchema items (e.g. Curves, 2D pad).
 *
 * Keeping this registry decoupled from both pure WebGL effect shader modules
 * and SettingsPanel.tsx prevents circular import cycles and keeps SettingsPanel compact.
 */
export const CUSTOM_WIDGETS: Record<string, React.ComponentType<any>> = {
  curves: CurvesSettings,
  vignette: VignetteSettings,
};
