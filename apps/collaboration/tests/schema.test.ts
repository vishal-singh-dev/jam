/**
 * Unit tests for Yjs Whiteboard Schema and Manipulation Helpers (Phase 8).
 */

import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import {
  SCHEMA_VERSION,
  initializeBoardDoc,
  addCanvasObject,
  updateCanvasObject,
  removeCanvasObject,
  reorderLayers,
  setBoardSettings,
  getCanvasObject,
  getBoardSnapshot,
  TextCanvasObject,
  ShapeCanvasObject,
  StickerCanvasObject,
  ImageCanvasObject,
} from '../src/schema.js';

describe('Yjs Whiteboard Schema (Phase 8)', () => {
  it('initializes an empty document with schema version and default settings', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc, { backgroundColor: '#f0f0f0', gridEnabled: true });

    const snapshot = getBoardSnapshot(doc);
    expect(snapshot.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.settings.backgroundColor).toBe('#f0f0f0');
    expect(snapshot.settings.gridEnabled).toBe(true);
    expect(snapshot.layers).toEqual([]);
    expect(Object.keys(snapshot.objects)).toHaveLength(0);
  });

  it('adds and retrieves various canvas object kinds', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    const textObj: TextCanvasObject = {
      id: 'text-1',
      type: 'text',
      x: 100,
      y: 150,
      width: 200,
      height: 50,
      rotation: 0,
      content: 'Hello Antigravity Whiteboard',
      fontFamily: 'Inter',
      fontSize: 24,
      fill: '#111827',
      textAlign: 'center',
    };

    const shapeObj: ShapeCanvasObject = {
      id: 'shape-1',
      type: 'shape',
      x: 300,
      y: 400,
      width: 120,
      height: 120,
      rotation: 45,
      shapeType: 'rectangle',
      fill: '#3b82f6',
      stroke: '#1e40af',
      strokeWidth: 2,
    };

    const stickerObj: StickerCanvasObject = {
      id: 'sticker-1',
      type: 'sticker',
      x: 500,
      y: 200,
      width: 80,
      height: 80,
      rotation: 0,
      assetId: 'asset-sticker-123',
      mediaType: 'sticker',
      isAnimated: false,
    };

    const imageObj: ImageCanvasObject = {
      id: 'image-1',
      type: 'image',
      x: 50,
      y: 50,
      width: 400,
      height: 300,
      rotation: 0,
      assetId: 'asset-image-456',
      mediaType: 'gif',
      isAnimated: true,
    };

    addCanvasObject(doc, textObj);
    addCanvasObject(doc, shapeObj);
    addCanvasObject(doc, stickerObj);
    addCanvasObject(doc, imageObj);

    expect(getCanvasObject(doc, 'text-1')).toEqual(textObj);
    expect(getCanvasObject(doc, 'shape-1')).toEqual(shapeObj);
    expect(getCanvasObject(doc, 'sticker-1')).toEqual(stickerObj);
    expect(getCanvasObject(doc, 'image-1')).toEqual(imageObj);

    const snapshot = getBoardSnapshot(doc);
    expect(snapshot.layers).toEqual(['text-1', 'shape-1', 'sticker-1', 'image-1']);
    expect(Object.keys(snapshot.objects)).toHaveLength(4);
  });

  it('updates canvas object properties granularly', () => {
    const doc = new Y.Doc();
    const textObj: TextCanvasObject = {
      id: 'text-2',
      type: 'text',
      x: 10,
      y: 20,
      width: 100,
      height: 40,
      rotation: 0,
      content: 'Initial text',
      fontFamily: 'Inter',
      fontSize: 16,
      fill: '#000000',
    };

    addCanvasObject(doc, textObj);
    const updated = updateCanvasObject(doc, 'text-2', {
      x: 150,
      content: 'Updated text content',
      fill: '#dc2626',
    });

    expect(updated).toBe(true);
    const fetched = getCanvasObject(doc, 'text-2') as TextCanvasObject;
    expect(fetched.x).toBe(150);
    expect(fetched.y).toBe(20); // Unchanged
    expect(fetched.content).toBe('Updated text content');
    expect(fetched.fill).toBe('#dc2626');
    expect(fetched.fontSize).toBe(16); // Unchanged
  });

  it('removes canvas object and updates layers array', () => {
    const doc = new Y.Doc();
    addCanvasObject(doc, {
      id: 'obj-a',
      type: 'shape',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      shapeType: 'circle',
      fill: '#000',
      stroke: '#000',
      strokeWidth: 1,
    });
    addCanvasObject(doc, {
      id: 'obj-b',
      type: 'shape',
      x: 10,
      y: 10,
      width: 10,
      height: 10,
      rotation: 0,
      shapeType: 'circle',
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
    });

    expect(getBoardSnapshot(doc).layers).toEqual(['obj-a', 'obj-b']);

    const removed = removeCanvasObject(doc, 'obj-a');
    expect(removed).toBe(true);
    expect(getCanvasObject(doc, 'obj-a')).toBeNull();
    expect(getBoardSnapshot(doc).layers).toEqual(['obj-b']);
  });

  it('reorders layers correctly', () => {
    const doc = new Y.Doc();
    const ids = ['layer-1', 'layer-2', 'layer-3'];
    for (const id of ids) {
      addCanvasObject(doc, {
        id,
        type: 'shape',
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        rotation: 0,
        shapeType: 'rectangle',
        fill: '#000',
        stroke: '#000',
        strokeWidth: 1,
      });
    }

    expect(getBoardSnapshot(doc).layers).toEqual(['layer-1', 'layer-2', 'layer-3']);

    reorderLayers(doc, ['layer-3', 'layer-1', 'layer-2']);
    expect(getBoardSnapshot(doc).layers).toEqual(['layer-3', 'layer-1', 'layer-2']);
  });

  it('supports concurrent property edits without field-level overwrite', () => {
    // Simulate peer A and peer B connecting to same doc state
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const shapeObj: ShapeCanvasObject = {
      id: 'concurrent-shape',
      type: 'shape',
      x: 100,
      y: 100,
      width: 50,
      height: 50,
      rotation: 0,
      shapeType: 'rectangle',
      fill: '#10b981',
      stroke: '#059669',
      strokeWidth: 1,
    };

    addCanvasObject(docA, shapeObj);
    // Sync initial state to docB
    const initialSync = Y.encodeStateAsUpdate(docA);
    Y.applyUpdate(docB, initialSync);

    // Peer A moves shape to x: 500
    updateCanvasObject(docA, 'concurrent-shape', { x: 500 });

    // Peer B concurrently changes fill color to #ef4444
    updateCanvasObject(docB, 'concurrent-shape', { fill: '#ef4444' });

    // Exchange updates
    const updateA = Y.encodeStateAsUpdate(docA);
    const updateB = Y.encodeStateAsUpdate(docB);

    Y.applyUpdate(docA, updateB);
    Y.applyUpdate(docB, updateA);

    // Both peers should converge to having both edits: x: 500 AND fill: #ef4444
    const resA = getCanvasObject(docA, 'concurrent-shape') as ShapeCanvasObject;
    const resB = getCanvasObject(docB, 'concurrent-shape') as ShapeCanvasObject;

    expect(resA.x).toBe(500);
    expect(resA.fill).toBe('#ef4444');
    expect(resB.x).toBe(500);
    expect(resB.fill).toBe('#ef4444');
  });

  it('resolves delete-vs-edit cleanly using CRDT rules', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    addCanvasObject(docA, {
      id: 'conflict-obj',
      type: 'text',
      x: 0,
      y: 0,
      width: 50,
      height: 20,
      rotation: 0,
      content: 'Original',
      fontFamily: 'Inter',
      fontSize: 12,
      fill: '#000',
    });

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Peer A deletes
    removeCanvasObject(docA, 'conflict-obj');

    // Peer B edits
    updateCanvasObject(docB, 'conflict-obj', { content: 'Edited by B' });

    // Sync
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // CRDT converges to matching state across both peers
    const objA = getCanvasObject(docA, 'conflict-obj');
    const objB = getCanvasObject(docB, 'conflict-obj');
    expect(objA).toEqual(objB);
  });
});
