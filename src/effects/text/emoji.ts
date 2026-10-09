/**
 * Sentry Emoji Grid Effect (Phase 5 - TEXT)
 *
 * Maps cells to a curated set of standard unbranded Unicode emoji ordered by visual luminance.
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { EmojiParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class EmojiEffect implements EffectDefinition<EmojiParams> {
  readonly id = 'emoji' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Emoji Mosaic';
  readonly description = 'Recreates image using a luminance-ordered set of standard Unicode emoji';

  readonly defaultParams: EmojiParams = {
    kind: 'emoji',
    cellSize: 0.024,
    characterOpacity: 1.0,
    color: '#ffffff',
    backgroundColor: '#0b1017',
    preserveColors: true,
    drawBackground: false,
    backgroundBlur: 0,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
      min: 0.010,
      max: 0.080,
      step: 0.001,
      default: 0.024,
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
      key: 'backgroundColor',
      label: 'Background Color',
      default: '#0b1017',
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

  render(context: EffectRenderContext, params: EmojiParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'emoji',
      glyphs: GLYPH_SETS.EMOJI,
      fontSize: 32,
      isEmoji: true,
    });

    textSubsystem.renderTextEffect(context, atlas, 4, params);
  }

  dispose(): void {}
}
