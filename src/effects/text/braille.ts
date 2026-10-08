/**
 * Sentry Braille Pattern Effect (Phase 5 - TEXT)
 *
 * Evaluates 2x4 sub-cell dot density per grid cell using GPU sub-sampling,
 * mapping precisely to one of 256 standard Unicode Braille patterns (U+2800..U+28FF).
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { BrailleParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class BrailleEffect implements EffectDefinition<BrailleParams> {
  readonly id = 'braille' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Braille';
  readonly description = 'Sub-samples 2x4 dot matrices to render 256 Unicode Braille patterns';

  readonly defaultParams: BrailleParams = {
    kind: 'braille',
    cellSize: 0.018,
    characterOpacity: 1.0,
    color: '#ffffff',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
    threshold: 0.5,
    invert: false,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
      min: 0.006,
      max: 0.060,
      step: 0.001,
      default: 0.018,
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
      label: 'Dot Color',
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
      type: 'slider',
      key: 'threshold',
      label: 'Dot Threshold',
      min: 0.1,
      max: 0.9,
      step: 0.02,
      default: 0.5,
    },
    {
      type: 'toggle',
      key: 'invert',
      label: 'Invert Dots',
      default: false,
    },
  ];

  render(context: EffectRenderContext, params: BrailleParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'braille',
      glyphs: GLYPH_SETS.BRAILLE,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 3, params, {
      threshold: params.threshold,
      invert: params.invert,
    });
  }

  dispose(): void {}
}
