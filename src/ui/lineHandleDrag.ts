import { layerStore } from '../layers/store';
import { LineSegment, LayerParams } from '../layers/types';

/**
 * Controller managing interactive line-handle drags on the canvas overlay.
 * Guarantees transaction atomicity: coalesces intermediate pointer updates into exactly
 * one undoable step on pointerup, pointercancel, lostpointercapture, window blur,
 * or component unmount.
 */
export class LineHandleDragController {
  private draggingHandle: 'p1' | 'p2' | null = null;

  get isDragging(): boolean {
    return this.draggingHandle !== null;
  }

  get currentHandle(): 'p1' | 'p2' | null {
    return this.draggingHandle;
  }

  start(handle: 'p1' | 'p2'): void {
    this.draggingHandle = handle;
    layerStore.beginTransaction();
  }

  move(
    u: number,
    v: number,
    activeLayerId: string,
    currentParams: LayerParams,
    lineParam: LineSegment
  ): void {
    if (!this.draggingHandle) return;
    const updatedLine: LineSegment =
      this.draggingHandle === 'p1'
        ? { ...lineParam, x1: u, y1: v }
        : { ...lineParam, x2: u, y2: v };

    layerStore.updateParams(activeLayerId, {
      ...currentParams,
      line: updatedLine,
    } as LayerParams);
  }

  commit(): boolean {
    if (this.draggingHandle) {
      this.draggingHandle = null;
      layerStore.commit();
      return true;
    }
    return false;
  }

  onPointerUp(): boolean {
    return this.commit();
  }

  onPointerCancel(): boolean {
    return this.commit();
  }

  onLostPointerCapture(): boolean {
    return this.commit();
  }

  onWindowBlur(): boolean {
    return this.commit();
  }

  onComponentUnmount(): boolean {
    return this.commit();
  }
}
