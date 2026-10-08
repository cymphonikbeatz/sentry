/**
 * Sentry Matrix Rain Effect (Phase 5 - TEXT)
 *
 * Falling digital rain character columns modulated by underlying photo luminance.
 * Animated continuously per frame via opt-in "live" layer flag.
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { MatrixRainParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class MatrixRainEffect implements EffectDefinition<MatrixRainParams> {
  readonly id = 'matrix_rain' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Matrix Rain';
  readonly description = 'Animated falling digital rain streams modulated by image luminance';
  readonly isLive = true;

  readonly defaultParams: MatrixRainParams = {
    kind: 'matrix_rain',
    cellSize: 0.016,
    characterOpacity: 1.0,
    color: '#00ff66',
    headColor: '#d1fae5',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
    speed: 1.5,
    tailLength: 12,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Stream Density (Cell Size)',
      min: 0.006,
      max: 0.050,
      step: 0.001,
      default: 0.016,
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
      label: 'Stream Color',
      default: '#00ff66',
    },
    {
      type: 'color',
      key: 'headColor',
      label: 'Droplet Head Color',
      default: '#d1fae5',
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
      key: 'speed',
      label: 'Fall Speed',
      min: 0.2,
      max: 5.0,
      step: 0.1,
      default: 1.5,
    },
    {
      type: 'slider',
      key: 'tailLength',
      label: 'Stream Tail Length',
      min: 4,
      max: 32,
      step: 1,
      default: 12,
    },
  ];

  render(context: EffectRenderContext, params: MatrixRainParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'matrix',
      glyphs: GLYPH_SETS.MATRIX,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 6, params, {
      speed: params.speed,
      paramA: params.tailLength,
      headColor: params.headColor,
    });
  }

  dispose(): void {}
}
