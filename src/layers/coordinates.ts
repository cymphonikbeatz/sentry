/**
 * Sentry Viewport & Image Coordinate Transformation Engine (Phase 3)
 *
 * Pure functions for mapping between normalized image coordinates [0, 1]
 * and screen/canvas display coordinates, accounting for aspect-fit letterboxing/pillarboxing.
 */

export interface ViewportBounds {
  containerWidth: number;
  containerHeight: number;
  imageWidth: number;
  imageHeight: number;
  zoom?: number;
  panX?: number;
  panY?: number;
}

export interface FittedRect {
  x: number; // Offset from left edge of container
  y: number; // Offset from top edge of container
  width: number; // Rendered width of image
  height: number; // Rendered height of image
  scale: number; // Ratio of fitted dimension to source dimension
}

export interface ScreenCoord {
  x: number;
  y: number;
}

export interface NormalizedCoord {
  u: number; // [0, 1] across image width
  v: number; // [0, 1] across image height
}

/**
 * Calculates the exact aspect-fit bounding rectangle for an image within a container,
 * accounting for optional zoom scaling centered in the viewport and panning offsets.
 */
export function calculateAspectFit(bounds: ViewportBounds): FittedRect {
  const {
    containerWidth,
    containerHeight,
    imageWidth,
    imageHeight,
    zoom = 1.0,
    panX = 0,
    panY = 0,
  } = bounds;

  if (containerWidth <= 0 || containerHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0, scale: 1.0 };
  }

  const containerAspect = containerWidth / containerHeight;
  const imageAspect = imageWidth / imageHeight;

  let width: number;
  let height: number;
  let x: number;
  let y: number;
  let scale: number;

  if (containerAspect > imageAspect) {
    // Pillarbox: container is wider than image (bars on left/right)
    height = containerHeight;
    width = height * imageAspect;
    x = (containerWidth - width) / 2.0;
    y = 0.0;
    scale = height / imageHeight;
  } else {
    // Letterbox: container is taller than image (bars on top/bottom)
    width = containerWidth;
    height = width / imageAspect;
    x = 0.0;
    y = (containerHeight - height) / 2.0;
    scale = width / imageWidth;
  }

  if (zoom !== 1.0) {
    const cx = x + width / 2.0;
    const cy = y + height / 2.0;
    width = width * zoom;
    height = height * zoom;
    scale = scale * zoom;
    x = cx - width / 2.0;
    y = cy - height / 2.0;
  }

  if (panX !== 0) {
    x += panX;
  }
  if (panY !== 0) {
    y += panY;
  }

  return { x, y, width, height, scale };
}

/**
 * Transforms normalized image coordinate (u, v) in [0, 1] to screen/container pixel coordinates.
 * In normalized image UV space, v = 1.0 is the top edge and v = 0.0 is the bottom edge,
 * while in screen coordinates y = 0 is the top edge and increases downwards.
 */
export function imageToScreenCoords(
  coord: NormalizedCoord,
  bounds: ViewportBounds
): ScreenCoord {
  const rect = calculateAspectFit(bounds);
  return {
    x: rect.x + coord.u * rect.width,
    y: rect.y + (1.0 - coord.v) * rect.height,
  };
}

/**
 * Transforms screen/container pixel coordinate (x, y) to normalized image coordinate (u, v).
 * In normalized image UV space, v = 1.0 is the top edge and v = 0.0 is the bottom edge.
 * Clamps result to [0, 1] when clamp is true (default).
 */
export function screenToImageCoords(
  screen: ScreenCoord,
  bounds: ViewportBounds,
  clamp: boolean = true
): NormalizedCoord {
  const rect = calculateAspectFit(bounds);
  if (rect.width <= 0 || rect.height <= 0) {
    return { u: 0.5, v: 0.5 };
  }

  let u = (screen.x - rect.x) / rect.width;
  let v = 1.0 - (screen.y - rect.y) / rect.height;

  if (clamp) {
    u = Math.max(0.0, Math.min(1.0, u));
    v = Math.max(0.0, Math.min(1.0, v));
  }

  return { u, v };
}
