/**
 * Sentry Binary Code Effect (Phase 5 - TEXT)
 *
 * Maps cells to binary glyphs ("01") biased toward the visual luminance ratio.
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { BinaryCodeParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class BinaryCodeEffect implements EffectDefinition<BinaryCodeParams> {
  readonly id = 'binary_code' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Binary Code';
  readonly description = 'Renders photo using density-biased binary digits (0 and 1)';

  readonly defaultParams: BinaryCodeParams = {
    kind: 'binary_code',
    cellSize: 0.015,
    characterOpacity: 1.0,
    color: '#00ff66',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
    density: 1.0,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
      min: 0.005,
      max: 0.060,
      step: 0.001,
      default: 0.015,
      isSpatial: true,
    },
    {
      type: 'slider',
      key: 'characterOpacity',
      label: 'Character Opacity',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 1.0,
    },
    {
      type: 'color',
      key: 'color',
      label: 'Digit Color',
      default: '#00ff66',
    },
    {
      type: 'color',
      key: 'backgroundColor',
      label: 'Background Color',
      default: '#0b1017',
    },
    {
      type: 'toggle',
      key: 'preserveColors',
      label: 'Preserve Colors',
      default: false,
    },
    {
      type: 'toggle',
      key: 'drawBackground',
      label: 'Draw Background',
      default: false,
    },
    {
      type: 'slider',
      key: 'backgroundBlur',
      label: 'Background Blur',
      min: 0,
      max: 50,
      step: 1,
      default: 0,
      unit: 'px',
      visibleIf: (params: any) => Boolean(params.drawBackground),
    },
    {
      type: 'slider',
      key: 'density',
      label: 'Density Bias',
      min: 0.2,
      max: 2.0,
      step: 0.05,
      default: 1.0,
    },
  ];

  render(context: EffectRenderContext, params: BinaryCodeParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'binary',
      glyphs: GLYPH_SETS.BINARY,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 1, params, {
      paramA: params.density,
    });
  }

  dispose(): void {}
}
