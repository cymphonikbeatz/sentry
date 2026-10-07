import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Sidebar } from '../Sidebar';
import { layerStore } from '../../layers/store';

describe('Sidebar Category Badges (Item F)', () => {
  beforeEach(() => {
    cleanup();
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
  });

  it('hides category badges when zero effects are applied', () => {
    const { queryByTestId } = render(<Sidebar />);
    expect(queryByTestId('category-badge-pixel')).toBeNull();
    expect(queryByTestId('category-badge-tone')).toBeNull();
  });

  it('shows applied/available when effects are applied', () => {
    // Add 1 pixel effect
    layerStore.addEffectLayer('dithering');
    const { getByTestId, queryByTestId } = render(<Sidebar />);

    const pixelBadge = getByTestId('category-badge-pixel');
    expect(pixelBadge).not.toBeNull();
    expect(pixelBadge.textContent).toBe('1/9');

    // Tone still has 0 applied
    expect(queryByTestId('category-badge-tone')).toBeNull();
  });

  it('counts distinct effects and does not exceed available when duplicate effects are added', () => {
    // Add dithering twice and pixelate once (2 distinct pixel effects)
    layerStore.addEffectLayer('dithering');
    layerStore.addEffectLayer('dithering');
    layerStore.addEffectLayer('pixelate');

    const { getByTestId } = render(<Sidebar />);
    const pixelBadge = getByTestId('category-badge-pixel');
    expect(pixelBadge.textContent).toBe('2/9');
  });

  it('counts hidden/muted layers in the layer stack toward the badge', () => {
    layerStore.addEffectLayer('split_tone');
    const layers = layerStore.getState().layers;
    const splitToneLayer = layers.find((l) => l.effectId === 'split_tone');
    if (splitToneLayer) {
      layerStore.setVisible(splitToneLayer.id, false);
    }

    const { getByTestId } = render(<Sidebar />);
    const toneBadge = getByTestId('category-badge-tone');
    expect(toneBadge).not.toBeNull();
    expect(toneBadge.textContent).toBe('1/5');
  });
});
