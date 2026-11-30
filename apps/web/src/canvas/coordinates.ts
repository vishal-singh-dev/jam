/**
 * Coordinate Conversion and Geometry Utilities for Canvas Viewport (Phase 10).
 * Handles pan/zoom transformations, marquee bounds calculations, and screen-to-canvas mapping.
 */

import { Point, Rect, ViewportState } from './types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5.0;

/**
 * Converts screen/pointer coordinates (pixels relative to canvas element)
 * to world coordinates inside the canvas coordinate space.
 */
export function screenToCanvas(screenPoint: Point, viewport: ViewportState): Point {
  return {
    x: (screenPoint.x - viewport.x) / viewport.scale,
    y: (screenPoint.y - viewport.y) / viewport.scale,
  };
}

/**
 * Converts canvas world coordinates to screen pixel coordinates.
 */
export function canvasToScreen(canvasPoint: Point, viewport: ViewportState): Point {
  return {
    x: canvasPoint.x * viewport.scale + viewport.x,
    y: canvasPoint.y * viewport.scale + viewport.y,
  };
}

/**
 * Calculates new viewport state when zooming centered on a screen pointer point.
 * Preserves the world-space point directly underneath the cursor.
 */
export function calculateZoomAtPoint(
  viewport: ViewportState,
  pointerScreen: Point,
  scaleDelta: number,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): ViewportState {
  const newScale = Math.min(Math.max(viewport.scale * scaleDelta, minZoom), maxZoom);

  // World point before zoom
  const worldPoint = screenToCanvas(pointerScreen, viewport);

  // Compute new viewport x/y so the world point remains under pointerScreen
  const newX = pointerScreen.x - worldPoint.x * newScale;
  const newY = pointerScreen.y - worldPoint.y * newScale;

  return {
    x: newX,
    y: newY,
    scale: newScale,
  };
}

/**
 * Normalizes two arbitrary corner points into a valid rectangle with positive width/height.
 */
export function normalizeRect(p1: Point, p2: Point): Rect {
  const x = Math.min(p1.x, p2.x);
  const y = Math.min(p1.y, p2.y);
  const width = Math.abs(p2.x - p1.x);
  const height = Math.abs(p2.y - p1.y);
  return { x, y, width, height };
}

/**
 * Checks whether two axis-aligned bounding boxes intersect.
 */
export function rectsIntersect(r1: Rect, r2: Rect): boolean {
  return !(
    r2.x > r1.x + r1.width ||
    r2.x + r2.width < r1.x ||
    r2.y > r1.y + r1.height ||
    r2.y + r2.height < r1.y
  );
}

/**
 * Checks if a point lies inside a rectangle.
 */
export function isPointInRect(point: Point, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}
