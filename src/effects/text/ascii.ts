/**
 * Sentry ASCII Art Effect (Phase 5 - TEXT)
 *
 * Maps pixel cells to a luminance-ordered ASCII glyph ramp (" .:-=+*#%@").
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { AsciiParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class AsciiEffect implements EffectDefinition<AsciiParams> {
  readonly id = 'ascii' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'ASCII Art';
  readonly description = 'Renders photo as classic monospace ASCII characters';

  readonly defaultParams: AsciiParams = {
    kind: 'ascii',
    cellSize: 0.015,
    characterOpacity: 1.0,
    color: '#ffffff',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
    invert: false,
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
      label: 'Foreground Color',
      default: '#ffffff',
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
      type: 'toggle',
      key: 'invert',
      label: 'Invert Ramp',
      default: false,
    },
  ];

  render(context: EffectRenderContext, params: AsciiParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'ascii',
      glyphs: GLYPH_SETS.ASCII,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 0, params, {
      paramB: params.invert ? 1.0 : 0.0,
    });
  }

  dispose(): void {
    // Atlas and subsystem disposal managed centrally
  }
}
