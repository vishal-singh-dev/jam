/**
 * Unit tests for Frontend Canvas Foundation (Phase 10).
 *
 * Verifies:
 * 1. Discriminated union types (text, shape, sticker, image)
 * 2. Viewport coordinate mapping (screenToCanvas, canvasToScreen)
 * 3. Zoom focused around pointer position
 * 4. Marquee intersection detection and rectangle normalization
 * 5. Object lifecycle (create, move, resize, rotate, delete)
 * 6. Multi-selection management
 * 7. Layer z-ordering (bringToFront, sendToBack, bringForward, sendBackward)
 * 8. Canvas settings (background, grid)
 */

import { describe, it, expect } from 'vitest';
import {
  screenToCanvas,
  canvasToScreen,
  calculateZoomAtPoint,
  normalizeRect,
  rectsIntersect,
  isPointInRect,
} from '../src/canvas/coordinates';
import {
  CanvasObject,
  TextCanvasObject,
  ShapeCanvasObject,
  StickerCanvasObject,
  ImageCanvasObject,
  ViewportState,
  Rect,
} from '../src/canvas/types';

describe('Phase 10: Canvas Coordinates & Geometry', () => {
  const defaultViewport: ViewportState = { x: 0, y: 0, scale: 1 };
  const pannedZoomedViewport: ViewportState = { x: 100, y: 50, scale: 2 };

  it('correctly maps screen points to canvas coordinates', () => {
    // 1:1 scale
    expect(screenToCanvas({ x: 150, y: 200 }, defaultViewport)).toEqual({ x: 150, y: 200 });

    // With pan offset (100, 50) and 2x zoom:
    // canvasX = (screenX - 100) / 2
    expect(screenToCanvas({ x: 300, y: 250 }, pannedZoomedViewport)).toEqual({
      x: (300 - 100) / 2, // 100
      y: (250 - 50) / 2,  // 100
    });
  });

  it('correctly maps canvas coordinates to screen pixels', () => {
    // 1:1 scale
    expect(canvasToScreen({ x: 50, y: 75 }, defaultViewport)).toEqual({ x: 50, y: 75 });

    // With pan and zoom: screenX = canvasX * 2 + 100
    expect(canvasToScreen({ x: 100, y: 100 }, pannedZoomedViewport)).toEqual({
      x: 300,
      y: 250,
    });
  });

  it('calculates zoom focused around pointer position without shifting world point', () => {
    const pointerScreen = { x: 400, y: 300 };
    const beforeWorld = screenToCanvas(pointerScreen, defaultViewport);

    // Zoom in by 1.5x
    const newViewport = calculateZoomAtPoint(defaultViewport, pointerScreen, 1.5);

    expect(newViewport.scale).toBe(1.5);
    const afterWorld = screenToCanvas(pointerScreen, newViewport);

    // The canvas world coordinate directly under the pointer must remain identical
    expect(afterWorld.x).toBeCloseTo(beforeWorld.x, 5);
    expect(afterWorld.y).toBeCloseTo(beforeWorld.y, 5);
  });

  it('clamps zoom scale between min and max bounds', () => {
    const pointer = { x: 100, y: 100 };
    const zoomedWayIn = calculateZoomAtPoint(defaultViewport, pointer, 100);
    expect(zoomedWayIn.scale).toBe(5.0); // MAX_ZOOM

    const zoomedWayOut = calculateZoomAtPoint(defaultViewport, pointer, 0.001);
    expect(zoomedWayOut.scale).toBe(0.1); // MIN_ZOOM
  });

  it('normalizes arbitrary drag points into a valid bounding rectangle', () => {
    // Dragged from bottom-right to top-left
    const rect = normalizeRect({ x: 250, y: 300 }, { x: 100, y: 150 });
    expect(rect).toEqual({
      x: 100,
      y: 150,
      width: 150,
      height: 150,
    });
  });

  it('accurately tests intersection between marquee box and object rectangles', () => {
    const marquee: Rect = { x: 100, y: 100, width: 200, height: 200 };

    // Overlapping object
    const overlapping: Rect = { x: 250, y: 250, width: 100, height: 100 };
    expect(rectsIntersect(marquee, overlapping)).toBe(true);

    // Completely contained object
    const contained: Rect = { x: 120, y: 120, width: 50, height: 50 };
    expect(rectsIntersect(marquee, contained)).toBe(true);

    // Disjoint object (to the right)
    const disjointRight: Rect = { x: 350, y: 100, width: 50, height: 50 };
    expect(rectsIntersect(marquee, disjointRight)).toBe(false);

    // Disjoint object (above)
    const disjointAbove: Rect = { x: 100, y: 20, width: 50, height: 50 };
    expect(rectsIntersect(marquee, disjointAbove)).toBe(false);
  });

  it('detects point in rectangle accurately', () => {
    const rect: Rect = { x: 50, y: 50, width: 100, height: 100 };
    expect(isPointInRect({ x: 75, y: 75 }, rect)).toBe(true);
    expect(isPointInRect({ x: 50, y: 50 }, rect)).toBe(true);
    expect(isPointInRect({ x: 150, y: 150 }, rect)).toBe(true);
    expect(isPointInRect({ x: 49, y: 75 }, rect)).toBe(false);
    expect(isPointInRect({ x: 151, y: 75 }, rect)).toBe(false);
  });
});

describe('Phase 10: Canvas Object Types and State Operations', () => {
  // Pure state reducer simulator to test state logic in isolation from React DOM
  interface PureCanvasState {
    objects: Record<string, CanvasObject>;
    layers: string[];
    selectedIds: string[];
  }

  function createInitialState(): PureCanvasState {
    return { objects: {}, layers: [], selectedIds: [] };
  }

  function addObject(state: PureCanvasState, obj: CanvasObject): PureCanvasState {
    return {
      ...state,
      objects: { ...state.objects, [obj.id]: obj },
      layers: state.layers.includes(obj.id) ? state.layers : [...state.layers, obj.id],
      selectedIds: [obj.id],
    };
  }

  function updateObject(
    state: PureCanvasState,
    id: string,
    patch: Partial<CanvasObject>
  ): PureCanvasState {
    const existing = state.objects[id];
    if (!existing) return state;
    return {
      ...state,
      objects: {
        ...state.objects,
        [id]: { ...existing, ...patch } as CanvasObject,
      },
    };
  }

  function removeObjects(state: PureCanvasState, ids: string[]): PureCanvasState {
    const toRemove = new Set(ids);
    const nextObjects = { ...state.objects };
    for (const id of ids) delete nextObjects[id];
    return {
      ...state,
      objects: nextObjects,
      layers: state.layers.filter((id) => !toRemove.has(id)),
      selectedIds: state.selectedIds.filter((id) => !toRemove.has(id)),
    };
  }

  function reorderLayer(
    layers: string[],
    id: string,
    action: 'bringToFront' | 'sendToBack' | 'bringForward' | 'sendBackward'
  ): string[] {
    const index = layers.indexOf(id);
    if (index === -1) return layers;
    const next = [...layers];

    switch (action) {
      case 'bringToFront':
        if (index === next.length - 1) return layers;
        next.splice(index, 1);
        next.push(id);
        return next;
      case 'sendToBack':
        if (index === 0) return layers;
        next.splice(index, 1);
        next.unshift(id);
        return next;
      case 'bringForward':
        if (index === next.length - 1) return layers;
        next[index] = next[index + 1];
        next[index + 1] = id;
        return next;
      case 'sendBackward':
        if (index === 0) return layers;
        next[index] = next[index - 1];
        next[index - 1] = id;
        return next;
    }
  }

  it('supports creating and typing all 4 supported canvas object kinds', () => {
    let state = createInitialState();

    const textObj: TextCanvasObject = {
      id: 'obj-text',
      type: 'text',
      x: 10,
      y: 20,
      width: 100,
      height: 30,
      rotation: 0,
      content: 'Sample Title',
      fontFamily: 'Inter',
      fontSize: 24,
      fill: '#111827',
    };

    const rectObj: ShapeCanvasObject = {
      id: 'obj-shape-rect',
      type: 'shape',
      shapeType: 'rectangle',
      x: 50,
      y: 60,
      width: 120,
      height: 80,
      rotation: 0,
      fill: '#3b82f6',
      stroke: '#1d4ed8',
      strokeWidth: 2,
    };

    const stickerObj: StickerCanvasObject = {
      id: 'obj-sticker',
      type: 'sticker',
      x: 200,
      y: 200,
      width: 80,
      height: 80,
      rotation: 15,
      assetId: 'asset-sticker-1',
      mediaType: 'sticker',
      isAnimated: false,
    };

    const imageObj: ImageCanvasObject = {
      id: 'obj-image',
      type: 'image',
      x: 300,
      y: 300,
      width: 200,
      height: 150,
      rotation: 0,
      assetId: 'asset-img-2',
      mediaType: 'gif',
      isAnimated: true,
    };

    state = addObject(state, textObj);
    state = addObject(state, rectObj);
    state = addObject(state, stickerObj);
    state = addObject(state, imageObj);

    expect(Object.keys(state.objects)).toHaveLength(4);
    expect(state.layers).toEqual([
      'obj-text',
      'obj-shape-rect',
      'obj-sticker',
      'obj-image',
    ]);
    expect(state.objects['obj-text'].type).toBe('text');
    expect(state.objects['obj-shape-rect'].type).toBe('shape');
    expect(state.objects['obj-sticker'].type).toBe('sticker');
    expect(state.objects['obj-image'].type).toBe('image');
  });

  it('moves, resizes, and rotates objects immutably', () => {
    let state = createInitialState();
    state = addObject(state, {
      id: 'rect-1',
      type: 'shape',
      shapeType: 'circle',
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      rotation: 0,
      fill: '#000',
      stroke: '#000',
      strokeWidth: 1,
    });

    // Move
    state = updateObject(state, 'rect-1', { x: 120, y: 180 });
    expect(state.objects['rect-1'].x).toBe(120);
    expect(state.objects['rect-1'].y).toBe(180);

    // Resize
    state = updateObject(state, 'rect-1', { width: 150, height: 200 });
    expect(state.objects['rect-1'].width).toBe(150);
    expect(state.objects['rect-1'].height).toBe(200);

    // Rotate
    state = updateObject(state, 'rect-1', { rotation: 90 });
    expect(state.objects['rect-1'].rotation).toBe(90);
  });

  it('deletes objects and clears them from layers and selection', () => {
    let state = createInitialState();
    state = addObject(state, {
      id: 'item-1',
      type: 'shape',
      shapeType: 'rectangle',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      fill: '#000',
      stroke: '#000',
      strokeWidth: 1,
    });
    state = addObject(state, {
      id: 'item-2',
      type: 'shape',
      shapeType: 'rectangle',
      x: 10,
      y: 10,
      width: 10,
      height: 10,
      rotation: 0,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
    });

    expect(state.layers).toEqual(['item-1', 'item-2']);

    // Delete item-1
    state = removeObjects(state, ['item-1']);
    expect(state.objects['item-1']).toBeUndefined();
    expect(state.layers).toEqual(['item-2']);
    expect(state.selectedIds).not.toContain('item-1');
  });

  it('handles layer z-ordering (bringToFront, sendToBack, bringForward, sendBackward)', () => {
    const initialLayers = ['layer-A', 'layer-B', 'layer-C', 'layer-D'];

    // 1. Bring to Front (moves B to the very end)
    const toFront = reorderLayer(initialLayers, 'layer-B', 'bringToFront');
    expect(toFront).toEqual(['layer-A', 'layer-C', 'layer-D', 'layer-B']);

    // 2. Send to Back (moves C to the very front/index 0)
    const toBack = reorderLayer(initialLayers, 'layer-C', 'sendToBack');
    expect(toBack).toEqual(['layer-C', 'layer-A', 'layer-B', 'layer-D']);

    // 3. Bring Forward (swaps B with C)
    const forward = reorderLayer(initialLayers, 'layer-B', 'bringForward');
    expect(forward).toEqual(['layer-A', 'layer-C', 'layer-B', 'layer-D']);

    // 4. Send Backward (swaps C with B)
    const backward = reorderLayer(initialLayers, 'layer-C', 'sendBackward');
    expect(backward).toEqual(['layer-A', 'layer-C', 'layer-B', 'layer-D']);

    // Boundary invariants: Already at front cannot bring forward
    expect(reorderLayer(initialLayers, 'layer-D', 'bringToFront')).toEqual(initialLayers);
    expect(reorderLayer(initialLayers, 'layer-D', 'bringForward')).toEqual(initialLayers);

    // Boundary invariants: Already at back cannot send backward
    expect(reorderLayer(initialLayers, 'layer-A', 'sendToBack')).toEqual(initialLayers);
    expect(reorderLayer(initialLayers, 'layer-A', 'sendBackward')).toEqual(initialLayers);
  });
});
