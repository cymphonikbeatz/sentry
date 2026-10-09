/**
 * Sentry Hex Dump Effect (Phase 5 - TEXT)
 *
 * Renders two hexadecimal characters ("0123456789ABCDEF") per grid cell,
 * formatting image luminance as authentic hex byte values (e.g. 00, 3A, FF).
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { HexDumpParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class HexDumpEffect implements EffectDefinition<HexDumpParams> {
  readonly id = 'hex_dump' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Hex Dump';
  readonly description = 'Formats pixels as 2-character hexadecimal byte pairs (00-FF)';

  readonly defaultParams: HexDumpParams = {
    kind: 'hex_dump',
    cellSize: 0.020,
    characterOpacity: 1.0,
    color: '#38bdf8',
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
      label: 'Byte Color',
      default: '#38bdf8',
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

  render(context: EffectRenderContext, params: HexDumpParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'hex',
      glyphs: GLYPH_SETS.HEX,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 2, params);
  }

  dispose(): void {}
}
