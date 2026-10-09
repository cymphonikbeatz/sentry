/**
 * Sentry Typewriter Effect (Phase 5 - TEXT)
 *
 * Progressively reveals ASCII characters left-to-right, line-by-line across an animation timer.
 * Live layer with interactive progress scrubbing and static snapshot exportability.
 * Thin configuration over shared character-grid rendering subsystem.
 */

import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { TypewriterParams } from '../../layers/types';
import { fontAtlasManager, GLYPH_SETS } from './atlas';
import { textSubsystem } from './textSubsystem';

export class TypewriterEffect implements EffectDefinition<TypewriterParams> {
  readonly id = 'typewriter' as const;
  readonly category = 'TEXT' as const;
  readonly label = 'Typewriter';
  readonly description = 'Progressively reveals ASCII characters line-by-line on an animation timer';
  readonly isLive = true;

  readonly defaultParams: TypewriterParams = {
    kind: 'typewriter',
    cellSize: 0.016,
    characterOpacity: 1.0,
    color: '#ffffff',
    backgroundColor: '#0b1017',
    preserveColors: false,
    drawBackground: false,
    backgroundBlur: 0,
    speed: 0.0,
    progress: 1.0,
    showCursor: true,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'cellSize',
      label: 'Cell Size',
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
      label: 'Character Color',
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
      key: 'speed',
      label: 'Typing Speed',
      min: 0.0,
      max: 5.0,
      step: 0.1,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'progress',
      label: 'Reveal Progress',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 1.0,
    },
    {
      type: 'toggle',
      key: 'showCursor',
      label: 'Blinking Cursor',
      default: true,
    },
  ];

  render(context: EffectRenderContext, params: TypewriterParams): void {
    const atlas = fontAtlasManager.getAtlas(context.gl, {
      id: 'typewriter',
      glyphs: GLYPH_SETS.TYPEWRITER,
      fontSize: 32,
    });

    textSubsystem.renderTextEffect(context, atlas, 7, params, {
      speed: params.speed,
      paramA: params.progress,
      paramB: params.showCursor ? 1.0 : 0.0,
    });
  }

  dispose(): void {}
}
