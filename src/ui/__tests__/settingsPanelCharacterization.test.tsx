import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { SettingsPanel } from '../SettingsPanel';
import { layerStore } from '../../layers/store';
import { getAllEffects, getEffect } from '../../effects/registry';
import { VignetteParams, BloomParams } from '../../layers/types';

describe('SettingsPanel Characterization Tests (Step 1 Safety Net)', () => {
  beforeEach(() => {
    let idCounter = 1;
    vi.spyOn(crypto, 'randomUUID').mockImplementation(
      () => `fixed-0000-0000-0000-${String(idCounter++).padStart(12, '0')}` as `${string}-${string}-${string}-${string}-${string}`
    );
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  // --------------------------------------------------------------------------
  // 1. All 35 Effects Default Render & DOM Structure Characterization
  // --------------------------------------------------------------------------
  const effects = getAllEffects();

  it(`registers exactly 39 effects`, () => {
    expect(effects.length).toBe(39);
  });

  effects.forEach((effectDef) => {
    it(`renders settings UI for effect "${effectDef.id}" (${effectDef.label}) with default params`, () => {
      const layer = layerStore.addEffectLayer(effectDef.id);
      expect(layer).toBeDefined();
      expect(layerStore.getState().activeLayerId).toBe(layer!.id);

      const { container } = render(<SettingsPanel />);

      // Verify effect title header & category tag
      expect(container.querySelector('.effect-name-title')?.textContent).toBe(effectDef.label);
      expect(container.querySelector('.effect-tag')?.textContent).toBe(effectDef.category);
      expect(container.querySelector('[data-testid="effect-reset-btn"]')).toBeTruthy();

      // Verify custom widgets or schema items
      if (effectDef.id === 'curves') {
        expect(container.querySelector('[data-testid="curves-editor"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="curves-svg"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="curves-channel-master"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="curves-reset-channel"]')).toBeTruthy();
      } else if (effectDef.id === 'vignette') {
        expect(container.querySelector('[data-testid="vignette-coordinate-pad"]')).toBeTruthy();
        effectDef.paramSchema.forEach((param) => {
          expect(container.querySelector(`[data-testid="param-slider-${param.key}"]`)).toBeTruthy();
        });
      } else {
        effectDef.paramSchema.forEach((param) => {
          // backgroundBlur is conditionally hidden when drawBackground is false (default)
          if (param.key === 'backgroundBlur' && !(effectDef.defaultParams as any).drawBackground) {
            return;
          }
          if (param.type === 'slider') {
            expect(container.querySelector(`[data-testid="param-slider-${param.key}"]`)).toBeTruthy();
            expect(container.querySelector(`[data-testid="param-input-${param.key}"]`)).toBeTruthy();
          } else if (param.type === 'toggle') {
            const toggleInputs = Array.from(container.querySelectorAll('.settings-toggle'));
            expect(toggleInputs.length).toBeGreaterThan(0);
          } else if (param.type === 'select') {
            const selects = Array.from(container.querySelectorAll('.settings-select'));
            expect(selects.length).toBeGreaterThan(0);
          } else if (param.type === 'color') {
            const colors = Array.from(container.querySelectorAll('.settings-color-input'));
            expect(colors.length).toBeGreaterThan(0);
          } else if (param.type === 'segmented') {
            const segmented = Array.from(container.querySelectorAll('.blend-space-btn'));
            expect(segmented.length).toBeGreaterThan(0);
          }
        });
      }

      // Snapshot the DOM structure for strict regression gating
      expect(container.querySelector('.settings-section:nth-of-type(2)')).toMatchSnapshot(
        `effect-${effectDef.id}-settings-dom`
      );
    });
  });

  // --------------------------------------------------------------------------
  // 2. Conditional Visibility: All 8 Text Effects (drawBackground & backgroundBlur)
  // --------------------------------------------------------------------------
  const textEffects = [
    'ascii',
    'binary_code',
    'hex_dump',
    'braille',
    'emoji',
    'morse_code',
    'matrix_rain',
    'typewriter',
  ];

  textEffects.forEach((effectId) => {
    it(`correctly toggles backgroundBlur conditional visibility for text effect "${effectId}"`, () => {
      const layer = layerStore.addEffectLayer(effectId)!;
      const layerId = layer.id;

      // Default state: drawBackground is false, backgroundBlur MUST be hidden
      const { container, rerender } = render(<SettingsPanel />);
      expect(container.querySelector('[data-testid="param-slider-backgroundBlur"]')).toBeNull();
      expect(container.querySelector('[data-testid="param-input-backgroundBlur"]')).toBeNull();
      expect(container).toMatchSnapshot(`text-effect-${effectId}-drawBackground-off`);

      // Set drawBackground: true
      act(() => {
        const cur = layerStore.getState().layers.find((l) => l.id === layerId)!.params;
        layerStore.updateParams(layerId, { ...cur, drawBackground: true });
      });

      rerender(<SettingsPanel />);
      // Now backgroundBlur MUST appear
      expect(container.querySelector('[data-testid="param-slider-backgroundBlur"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="param-input-backgroundBlur"]')).toBeTruthy();
      expect(container).toMatchSnapshot(`text-effect-${effectId}-drawBackground-on`);

      // Set drawBackground: false again
      act(() => {
        const cur = layerStore.getState().layers.find((l) => l.id === layerId)!.params;
        layerStore.updateParams(layerId, { ...cur, drawBackground: false });
      });

      rerender(<SettingsPanel />);
      // backgroundBlur MUST disappear again
      expect(container.querySelector('[data-testid="param-slider-backgroundBlur"]')).toBeNull();
      expect(container.querySelector('[data-testid="param-input-backgroundBlur"]')).toBeNull();
    });
  });

  // --------------------------------------------------------------------------
  // 3. Vignette Center (X/Y) Param Location & CoordinatePad2D Behavior
  // --------------------------------------------------------------------------
  it('confirms vignette centerX and centerY are real params in effect params and updates them', () => {
    const layer = layerStore.addEffectLayer('vignette')!;
    const layerId = layer.id;
    const initialParams = layer.params as VignetteParams;

    // Confirm centerX and centerY exist directly on layer params
    expect(initialParams.centerX).toBe(0.5);
    expect(initialParams.centerY).toBe(0.5);

    const { container } = render(<SettingsPanel />);

    const pad = container.querySelector('[data-testid="vignette-coordinate-pad"]') as HTMLElement;
    expect(pad).toBeTruthy();

    // Mock getBoundingClientRect
    pad.getBoundingClientRect = () => ({
      left: 100,
      top: 100,
      width: 200,
      height: 200,
      right: 300,
      bottom: 300,
      x: 100,
      y: 100,
      toJSON: () => {},
    });

    // Pointer down at clientX=250 (nx = (250-100)/200 = 0.75), clientY=150 (ny = 1 - (150-100)/200 = 0.75)
    fireEvent.pointerDown(pad, { clientX: 250, clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(pad, { pointerId: 1 });

    const updatedLayer = layerStore.getState().layers.find((l) => l.id === layerId)!;
    const updatedParams = updatedLayer.params as VignetteParams;

    expect(updatedParams.centerX).toBe(0.75);
    expect(updatedParams.centerY).toBe(0.75);

    // Verify undo restores original center
    act(() => {
      layerStore.undo();
    });

    const undoneLayer = layerStore.getState().layers.find((l) => l.id === layerId)!;
    const undoneParams = undoneLayer.params as VignetteParams;
    expect(undoneParams.centerX).toBe(0.5);
    expect(undoneParams.centerY).toBe(0.5);
  });

  // --------------------------------------------------------------------------
  // 4. NumericSliderControl: Pointer Drag & Undo Coalescing
  // --------------------------------------------------------------------------
  it('produces exactly one undo entry for a range slider pointer drag', () => {
    const layer = layerStore.addEffectLayer('exposure')!;
    const layerId = layer.id;
    const { container } = render(<SettingsPanel />);

    const slider = container.querySelector('[data-testid="param-slider-ev"]') as HTMLInputElement;
    expect(slider).toBeTruthy();
    const pastBefore = (layerStore as any).history.pastLength;

    // Pointer down begins transaction
    fireEvent.pointerDown(slider);

    // Multiple drag moves
    fireEvent.change(slider, { target: { value: '1.0' } });
    fireEvent.change(slider, { target: { value: '1.5' } });
    fireEvent.change(slider, { target: { value: '2.0' } });

    // Pointer up commits transaction
    fireEvent.pointerUp(slider);

    const pastAfter = (layerStore as any).history.pastLength;
    // Exactly 1 new undo step
    expect(layerStore.canUndo).toBe(true);
    expect(pastAfter).toBe(pastBefore + 1);

    // Value updated
    const activeParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as any;
    expect(activeParams.ev).toBe(2.0);

    // Single undo restores to 0.0
    act(() => {
      layerStore.undo();
    });
    const restoredParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as any;
    expect(restoredParams.ev).toBe(0.0);
  });

  // --------------------------------------------------------------------------
  // 5. NumericSliderControl: Wheel Scrub with 200ms Debounce & Coalescing
  // --------------------------------------------------------------------------
  it('wheel scrub coalesces continuous gestures into one undo step, and separate gestures into two', () => {
    vi.useFakeTimers();

    layerStore.addEffectLayer('exposure');
    const { container } = render(<SettingsPanel />);

    const controlGroup = container.querySelector('.settings-control-group')!;
    expect(controlGroup).toBeTruthy();

    const pastBefore = (layerStore as any).history.pastLength;

    // First continuous scrub gesture: multiple wheel events within 100ms
    fireEvent.wheel(controlGroup, { deltaY: -25, deltaX: 0 }); // changes ~ +1 EV
    act(() => {
      vi.advanceTimersByTime(50);
    });
    fireEvent.wheel(controlGroup, { deltaY: -25, deltaX: 0 });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    fireEvent.wheel(controlGroup, { deltaY: -25, deltaX: 0 });

    // Debounce period expires (200 ms timeout)
    act(() => {
      vi.advanceTimersByTime(250);
    });

    const pastAfterFirstScrub = (layerStore as any).history.pastLength;
    // Exactly 1 undo entry created for the first continuous scrub
    expect(pastAfterFirstScrub).toBe(pastBefore + 1);

    // Second scrub gesture after a pause > 200 ms
    fireEvent.wheel(controlGroup, { deltaY: 25, deltaX: 0 });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    fireEvent.wheel(controlGroup, { deltaY: 25, deltaX: 0 });

    // Debounce period expires for second gesture
    act(() => {
      vi.advanceTimersByTime(250);
    });

    const pastAfterSecondScrub = (layerStore as any).history.pastLength;
    // Exactly 2 undo entries created total
    expect(pastAfterSecondScrub).toBe(pastBefore + 2);
  });

  // --------------------------------------------------------------------------
  // 6. NumericSliderControl: Direct Text Input (Enter, Blur, Escape)
  // --------------------------------------------------------------------------
  it('numeric input commits clamped and step-rounded value on Enter and Blur, and cancels on Escape', () => {
    const layer = layerStore.addEffectLayer('exposure')!;
    const layerId = layer.id;
    const { container } = render(<SettingsPanel />);

    const input = container.querySelector('[data-testid="param-input-ev"]') as HTMLInputElement;
    expect(input.value).toBe('0.00');

    // 1. Enter commits clamped and step-rounded (step is 0.05, so 1.234 rounds to 1.25)
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1.234' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);

    let activeParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as any;
    expect(activeParams.ev).toBe(1.25);
    expect(input.value).toBe('1.25');

    // 2. Blur commits clamped value for out-of-bounds input
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '10.5' } });
    fireEvent.blur(input);

    activeParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as any;
    expect(activeParams.ev).toBe(5.0);
    expect(input.value).toBe('5.00');

    // 3. Escape cancels pending draft input that was not committed
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'invalid-draft' } });
    expect(input.value).toBe('invalid-draft');
    fireEvent.keyDown(input, { key: 'Escape' });

    activeParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as any;
    // Parameter remains 5.0 (Escape reverted draft)
    expect(activeParams.ev).toBe(5.0);
    expect(input.value).toBe('5.00');
  });

  // --------------------------------------------------------------------------
  // 7. Reset Button Restores Default Params
  // --------------------------------------------------------------------------
  it('reset button restores default params with one transaction', () => {
    const layer = layerStore.addEffectLayer('bloom')!;
    const layerId = layer.id;
    act(() => {
      layerStore.updateParams(layerId, {
        kind: 'bloom',
        threshold: 0.1,
        softKnee: 0.9,
        strength: 0.2,
        spread: 0.1,
      });
    });

    const { container } = render(<SettingsPanel />);

    const resetBtn = container.querySelector('[data-testid="effect-reset-btn"]') as HTMLButtonElement;
    expect(resetBtn).toBeTruthy();

    const pastBefore = (layerStore as any).history.pastLength;
    fireEvent.click(resetBtn);

    const resetParams = layerStore.getState().layers.find((l) => l.id === layerId)!.params as BloomParams;
    const defaultParams = getEffect('bloom')!.defaultParams as BloomParams;

    expect(resetParams.threshold).toBe(defaultParams.threshold);
    expect(resetParams.softKnee).toBe(defaultParams.softKnee);
    expect(resetParams.strength).toBe(defaultParams.strength);
    expect(resetParams.spread).toBe(defaultParams.spread);

    const pastAfter = (layerStore as any).history.pastLength;
    expect(pastAfter).toBe(pastBefore + 1);
  });
});
