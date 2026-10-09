/**
 * Sentry Morse Code Effect (Phase 5 - TEXT)
 *
 * Maps pixel luminance to dot/dash Morse code signal bands.
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { MorseCodeParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class MorseCodeEffect implements EffectDefinition<MorseCodeParams> {
  readonly id = 'morse_code' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Morse Code';
  readonly description = 'Encodes pixel luminance levels into dot and dash Morse symbols';

  readonly defaultParams: MorseCodeParams = {
    kind: 'morse_code',
    cellSize: 0.020,
    characterOpacity: 1.0,
    color: '#fbbf24',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
      min: 0.008,
      max: 0.080,
      step: 0.001,
      default: 0.020,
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
      label: 'Signal Color',
      default: '#fbbf24',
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
  ];

  render(context: EffectRenderContext, params: MorseCodeParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'morse',
      glyphs: GLYPH_SETS.MORSE,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 5, params);
  }

  dispose(): void {}
}
