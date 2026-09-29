/**
 * Sentry Stack Presets - Core Types (Phase 3)
 */

import { Layer } from '../layers/types';

export type PresetLayer = Omit<Layer, 'id' | 'seed' | 'mask'> & {
  seed?: number;
  mask?: any;
};

export interface StackPreset {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly layers: readonly PresetLayer[];
  readonly isUserPreset?: boolean;
}

