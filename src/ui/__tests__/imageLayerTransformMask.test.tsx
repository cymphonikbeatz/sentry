import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { TransformOverlay } from '../TransformOverlay';
import { LayersPanel } from '../LayersPanel';
import { TopBar } from '../TopBar';
import { Sidebar } from '../Sidebar';
import { layerStore } from '../../layers/store';
import { ImageLayerParams } from '../../layers/types';
import { createEmptyMask, paintStrokeSegment } from '../../layers/mask';
import { compositor } from '../../layers/compositor';

describe('Image Layer, Transform Overlay & Masking Parity Tests', () => {
  beforeEach(() => {
    layerStore.newProject();
  });

  describe('TransformOverlay Interactive Drag Tests', () => {
    it('drags bounding box to translate layer with single undo step', () => {
      const imgLayer = layerStore.addImageLayer({
        name: 'Secondary Photo',
        offsetX: 0.0,
        offsetY: 0.0,
        scale: 1.0,
      });

      const { container } = render(
        <TransformOverlay
          layer={imgLayer}
          bounds={{
            containerWidth: 800,
            containerHeight: 600,
            imageWidth: 800,
            imageHeight: 600,
            zoom: 1.0,
            panX: 0,
            panY: 0,
          }}
          canvasWidth={800}
          canvasHeight={600}
        />
      );

      const bbox = container.querySelector('[data-testid="transform-bounding-box"]');
      expect(bbox).not.toBeNull();

      // Pointer down on bounding box (move handle)
      fireEvent.pointerDown(bbox!, { clientX: 400, clientY: 300, pointerId: 1 });

      // Move via window pointermove
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 480, clientY: 360, pointerId: 1 })
      );

      let currentParams = layerStore.getState().layers.find((l) => l.id === imgLayer.id)
        ?.params as ImageLayerParams;
      expect(currentParams.offsetX).toBeGreaterThan(0);
      expect(currentParams.offsetY).toBeLessThan(0); // GL v coordinate is inverted relative to screen Y

      // End drag via window pointerup
      window.dispatchEvent(
        new PointerEvent('pointerup', { clientX: 480, clientY: 360, pointerId: 1 })
      );

      // Verify single undo step
      expect(layerStore.canUndo).toBe(true);
      layerStore.undo();
      const undoneParams = layerStore.getState().layers.find((l) => l.id === imgLayer.id)
        ?.params as ImageLayerParams;
      expect(undoneParams.offsetX).toBe(0.0);
      expect(undoneParams.offsetY).toBe(0.0);
    });

    it('drags scale handle to resize image layer uniformly', () => {
      const imgLayer = layerStore.addImageLayer({
        name: 'Scale Test',
        scale: 1.0,
        maintainAspectRatio: true,
      });

      const { container } = render(
        <TransformOverlay
          layer={imgLayer}
          bounds={{
            containerWidth: 800,
            containerHeight: 600,
            imageWidth: 800,
            imageHeight: 600,
            zoom: 1.0,
          }}
          canvasWidth={800}
          canvasHeight={600}
        />
      );

      const handleSE = container.querySelector('[data-testid="transform-handle-se"]');
      expect(handleSE).not.toBeNull();

      fireEvent.pointerDown(handleSE!, { clientX: 500, clientY: 400, pointerId: 1 });

      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 550, clientY: 450, pointerId: 1 })
      );

      const currentParams = layerStore.getState().layers.find((l) => l.id === imgLayer.id)
        ?.params as ImageLayerParams;
      expect(currentParams.scale).toBeGreaterThan(1.0);

      window.dispatchEvent(
        new PointerEvent('pointerup', { clientX: 550, clientY: 450, pointerId: 1 })
      );
    });

    it('drags rotation zone to rotate image layer with Shift snapping', () => {
      const imgLayer = layerStore.addImageLayer({
        name: 'Rotate Test',
        rotation: 0,
      });

      const { container } = render(
        <TransformOverlay
          layer={imgLayer}
          bounds={{
            containerWidth: 800,
            containerHeight: 600,
            imageWidth: 800,
            imageHeight: 600,
            zoom: 1.0,
          }}
          canvasWidth={800}
          canvasHeight={600}
        />
      );

      const rotSE = container.querySelector('[data-testid="transform-rot-se"]');
      expect(rotSE).not.toBeNull();

      fireEvent.pointerDown(rotSE!, { clientX: 520, clientY: 420, pointerId: 1 });

      // Move with Shift key held -> snaps to 15°
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 510,
          clientY: 460,
          shiftKey: true,
          pointerId: 1,
        })
      );

      const currentParams = layerStore.getState().layers.find((l) => l.id === imgLayer.id)
        ?.params as ImageLayerParams;
      expect(currentParams.rotation % 15).toBe(0);

      window.dispatchEvent(
        new PointerEvent('pointerup', { clientX: 510, clientY: 460, pointerId: 1 })
      );
    });
  });

  describe('UI Add Image Layer Discoverability', () => {
    it('renders + Image Layer button in TopBar when an image is loaded', () => {
      const onAddSpy = vi.fn();
      const { getByTestId } = render(
        <TopBar
          onOpenImage={() => {}}
          onAddImageLayer={onAddSpy}
          imageLoaded={true}
          imageDimensions={{ width: 1920, height: 1080 }}
          getGlContext={() => null}
        />
      );

      const addBtn = getByTestId('topbar-add-image-layer');
      expect(addBtn).not.toBeNull();
      fireEvent.click(addBtn);
      expect(onAddSpy).toHaveBeenCalledTimes(1);
    });

    it('renders + Image Layer button in LayersPanel footer', () => {
      const onAddSpy = vi.fn();
      const { getByTestId } = render(<LayersPanel onAddImageLayer={onAddSpy} />);

      const addBtn = getByTestId('footer-add-image-layer');
      expect(addBtn).not.toBeNull();
      fireEvent.click(addBtn);
      expect(onAddSpy).toHaveBeenCalledTimes(1);
    });

    it('invokes onAddImageLayer when clicking Image Layer effect in Sidebar', () => {
      const onAddSpy = vi.fn();
      const { getByText } = render(<Sidebar onAddImageLayer={onAddSpy} />);

      const imgLayerBtn = getByText('Image Layer').closest('button');
      expect(imgLayerBtn).not.toBeNull();
      fireEvent.click(imgLayerBtn!);
      expect(onAddSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Layer Mask Raster & Orientation Parity', () => {
    it('paints mask with row 0 representing top edge of mask', () => {
      const mask = createEmptyMask(100, 100, 255);
      // Stamp round black brush at top edge (x: 50, y: 0)
      paintStrokeSegment(mask, 50, 0, 50, 0, 20, 1.0, 1.0, false);

      // Verify top center row is modified to 0 (hide)
      expect(mask.data[0 * 100 + 50]).toBe(0);
      // Bottom center row remains 255 (reveal)
      expect(mask.data[99 * 100 + 50]).toBe(255);
    });
  });
});
