/**
 * Unit tests for Frontend Yjs Document Adapter (Phase 12).
 *
 * Verifies:
 * 1. Schema parity with backend contract (meta, objects, settings, layers)
 * 2. Canvas-to-Yjs commands (create, update, batch update, delete, layer reorder, settings, reset)
 * 3. Yjs-to-canvas snapshot & observer reactivity
 * 4. Concurrent multi-client CRDT merging (independent objects & property-level edits)
 * 5. Binary round-trip serialization (Y.encodeStateAsUpdate / Y.applyUpdate)
 * 6. Local-origin scoped UndoManager (undoes local edits, preserves remote edits & init state)
 * 7. Transient UI state (selection, viewport, activeTool) excluded from Y.Doc
 */

import { describe, it, expect, vi } from 'vitest';
import * as Y from 'yjs';
import {
  DEFAULT_CANVAS_SETTINGS,
  INIT_ORIGIN,
  LOCAL_ORIGIN,
  SCHEMA_VERSION,
  addCanvasObject,
  createBoardUndoManager,
  extractLayersSnapshot,
  extractObjectsSnapshot,
  extractSettingsSnapshot,
  getBoardSnapshot,
  getLayersArray,
  getMetaMap,
  getObjectsMap,
  getSettingsMap,
  initializeBoardDoc,
  removeCanvasObjects,
  reorderLayerInDoc,
  resetBoardDoc,
  setBoardSettings,
  updateCanvasObject,
  updateCanvasObjects,
} from '../src/canvas/yjsDoc';
import { DrawCanvasObject, ShapeCanvasObject, TextCanvasObject } from '../src/canvas/types';

function makeTextObj(id: string, content = 'Hello'): TextCanvasObject {
  return {
    id,
    type: 'text',
    x: 100,
    y: 120,
    width: 200,
    height: 48,
    rotation: 0,
    content,
    fontFamily: 'Inter, sans-serif',
    fontSize: 20,
    fill: '#111827',
  };
}

function makeShapeObj(id: string, fill = '#3b82f6'): ShapeCanvasObject {
  return {
    id,
    type: 'shape',
    shapeType: 'rectangle',
    x: 50,
    y: 60,
    width: 140,
    height: 100,
    rotation: 0,
    fill,
    stroke: '#1d4ed8',
    strokeWidth: 2,
  };
}

describe('Phase 12: Frontend Yjs Document Adapter', () => {
  it('initializes Y.Doc with canonical meta, objects, settings, and layers collections', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    const meta = getMetaMap(doc);
    expect(meta.get('version')).toBe(SCHEMA_VERSION);
    expect(typeof meta.get('initializedAt')).toBe('string');

    const settings = extractSettingsSnapshot(doc);
    expect(settings).toEqual(DEFAULT_CANVAS_SETTINGS);
    expect(extractObjectsSnapshot(doc)).toEqual({});
    expect(extractLayersSnapshot(doc)).toEqual([]);

    // Ensure no transient UI state keys exist in Y.Doc
    expect(doc.share.has('selection')).toBe(false);
    expect(doc.share.has('selectedIds')).toBe(false);
    expect(doc.share.has('viewport')).toBe(false);
    expect(doc.share.has('activeTool')).toBe(false);
  });

  it('creates, updates, batch-updates, and deletes objects in Y.Doc', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    const text = makeTextObj('txt-1', 'Initial');
    const shape = makeShapeObj('shp-1');

    addCanvasObject(doc, text, LOCAL_ORIGIN);
    addCanvasObject(doc, shape, LOCAL_ORIGIN);

    expect(extractLayersSnapshot(doc)).toEqual(['txt-1', 'shp-1']);
    expect(getObjectsMap(doc).get('txt-1')).toBeInstanceOf(Y.Map);

    // Single update
    const updated = updateCanvasObject(doc, 'txt-1', { content: 'Edited', x: 250 }, LOCAL_ORIGIN);
    expect(updated).toBe(true);
    const snap1 = extractObjectsSnapshot(doc);
    expect((snap1['txt-1'] as TextCanvasObject).content).toBe('Edited');
    expect(snap1['txt-1'].x).toBe(250);

    // Batch update
    const batchOk = updateCanvasObjects(
      doc,
      {
        'txt-1': { y: 300 },
        'shp-1': { fill: '#ef4444' },
      },
      LOCAL_ORIGIN
    );
    expect(batchOk).toBe(true);
    const snap2 = extractObjectsSnapshot(doc);
    expect(snap2['txt-1'].y).toBe(300);
    expect((snap2['shp-1'] as ShapeCanvasObject).fill).toBe('#ef4444');

    // Delete
    const removed = removeCanvasObjects(doc, ['txt-1'], LOCAL_ORIGIN);
    expect(removed).toBe(true);
    expect(extractObjectsSnapshot(doc)['txt-1']).toBeUndefined();
    expect(extractLayersSnapshot(doc)).toEqual(['shp-1']);
  });

  it('triggers Y.Doc observers when transactions occur', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    const objectsObserver = vi.fn();
    const layersObserver = vi.fn();
    const settingsObserver = vi.fn();

    getObjectsMap(doc).observeDeep(objectsObserver);
    getLayersArray(doc).observe(layersObserver);
    getSettingsMap(doc).observe(settingsObserver);

    addCanvasObject(doc, makeTextObj('txt-obs'), LOCAL_ORIGIN);
    expect(objectsObserver).toHaveBeenCalledTimes(1);
    expect(layersObserver).toHaveBeenCalledTimes(1);

    setBoardSettings(doc, { backgroundColor: '#1e293b' }, LOCAL_ORIGIN);
    expect(settingsObserver).toHaveBeenCalledTimes(1);
    expect(extractSettingsSnapshot(doc).backgroundColor).toBe('#1e293b');
  });

  it('reorders layers in Y.Array cleanly', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    addCanvasObject(doc, makeShapeObj('a'), LOCAL_ORIGIN);
    addCanvasObject(doc, makeShapeObj('b'), LOCAL_ORIGIN);
    addCanvasObject(doc, makeShapeObj('c'), LOCAL_ORIGIN);

    expect(extractLayersSnapshot(doc)).toEqual(['a', 'b', 'c']);

    reorderLayerInDoc(doc, 'a', 'bringToFront', LOCAL_ORIGIN);
    expect(extractLayersSnapshot(doc)).toEqual(['b', 'c', 'a']);

    reorderLayerInDoc(doc, 'a', 'sendBackward', LOCAL_ORIGIN);
    expect(extractLayersSnapshot(doc)).toEqual(['b', 'a', 'c']);

    reorderLayerInDoc(doc, 'c', 'sendToBack', LOCAL_ORIGIN);
    expect(extractLayersSnapshot(doc)).toEqual(['c', 'b', 'a']);

    reorderLayerInDoc(doc, 'c', 'bringForward', LOCAL_ORIGIN);
    expect(extractLayersSnapshot(doc)).toEqual(['b', 'c', 'a']);
  });

  it('merges concurrent independent object edits and property-level edits across two Y.Docs', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    initializeBoardDoc(docA);
    const sharedShape = makeShapeObj('shared-1', '#3b82f6');
    addCanvasObject(docA, sharedShape, INIT_ORIGIN);

    // Sync initial state from A -> B
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Concurrent edits while disconnected:
    // Client A moves shared-1 and adds obj-A
    updateCanvasObject(docA, 'shared-1', { x: 400, y: 450 }, LOCAL_ORIGIN);
    addCanvasObject(docA, makeTextObj('obj-A', 'From A'), LOCAL_ORIGIN);

    // Client B changes shared-1 fill color and adds obj-B
    updateCanvasObject(docB, 'shared-1', { fill: '#10b981' }, LOCAL_ORIGIN);
    addCanvasObject(docB, makeTextObj('obj-B', 'From B'), LOCAL_ORIGIN);

    // Exchange updates
    const updateA = Y.encodeStateAsUpdate(docA);
    const updateB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, updateB, 'remote');
    Y.applyUpdate(docB, updateA, 'remote');

    const snapA = getBoardSnapshot(docA);
    const snapB = getBoardSnapshot(docB);

    // Both docs converge to identical state
    expect(snapA.objects).toEqual(snapB.objects);
    expect(snapA.layers).toEqual(snapB.layers);

    // Both concurrent property changes on shared-1 are preserved
    const mergedShared = snapA.objects['shared-1'] as ShapeCanvasObject;
    expect(mergedShared.x).toBe(400);
    expect(mergedShared.y).toBe(450);
    expect(mergedShared.fill).toBe('#10b981');

    // Both newly added objects exist
    expect(snapA.objects['obj-A']).toBeDefined();
    expect(snapA.objects['obj-B']).toBeDefined();
  });

  it('round-trips complete board state through binary Yjs encoding', () => {
    const sourceDoc = new Y.Doc();
    initializeBoardDoc(sourceDoc);
    addCanvasObject(sourceDoc, makeTextObj('t1', 'Persisted'), LOCAL_ORIGIN);
    addCanvasObject(sourceDoc, makeShapeObj('s1', '#ef4444'), LOCAL_ORIGIN);
    setBoardSettings(sourceDoc, { backgroundColor: '#f0f9ff', gridEnabled: false }, LOCAL_ORIGIN);

    const binary = Y.encodeStateAsUpdate(sourceDoc);

    const restoredDoc = new Y.Doc();
    Y.applyUpdate(restoredDoc, binary);

    const sourceSnap = getBoardSnapshot(sourceDoc);
    const restoredSnap = getBoardSnapshot(restoredDoc);

    expect(restoredSnap).toEqual(sourceSnap);
  });

  it('scopes UndoManager strictly to local origin and never undoes remote or init edits', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc, DEFAULT_CANVAS_SETTINGS, INIT_ORIGIN);
    const undoManager = createBoardUndoManager(doc, LOCAL_ORIGIN);

    // Initialization should not be undoable
    expect(undoManager.canUndo()).toBe(false);

    // 1. Remote collaborator adds an object (origin = 'remote')
    const remoteDoc = new Y.Doc();
    addCanvasObject(remoteDoc, makeTextObj('remote-1', 'Remote User'), 'remote-client');
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(remoteDoc), 'remote-sync');

    expect(extractObjectsSnapshot(doc)['remote-1']).toBeDefined();
    expect(undoManager.canUndo()).toBe(false);

    // 2. Local user adds an object (origin = LOCAL_ORIGIN)
    addCanvasObject(doc, makeTextObj('local-1', 'Local User'), LOCAL_ORIGIN);
    expect(extractObjectsSnapshot(doc)['local-1']).toBeDefined();
    expect(undoManager.canUndo()).toBe(true);

    // 3. Local undo removes local-1, but remote-1 stays untouched!
    undoManager.undo();
    expect(extractObjectsSnapshot(doc)['local-1']).toBeUndefined();
    expect(extractObjectsSnapshot(doc)['remote-1']).toBeDefined();
    expect(undoManager.canUndo()).toBe(false);
    expect(undoManager.canRedo()).toBe(true);

    // 4. Local redo restores local-1
    undoManager.redo();
    expect(extractObjectsSnapshot(doc)['local-1']).toBeDefined();
    expect(extractObjectsSnapshot(doc)['remote-1']).toBeDefined();

    // 5. Reset clears objects/layers and can be undone locally
    undoManager.stopCapturing();
    resetBoardDoc(doc, LOCAL_ORIGIN);
    expect(extractObjectsSnapshot(doc)).toEqual({});
    undoManager.undo();
    expect(extractObjectsSnapshot(doc)['local-1']).toBeDefined();

    undoManager.destroy();
  });

  it('persists and round-trips freehand DrawCanvasObject strokes in Y.Doc', () => {
    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    const stroke: DrawCanvasObject = {
      id: 'draw-1',
      type: 'draw',
      x: 40,
      y: 50,
      width: 120,
      height: 80,
      rotation: 0,
      points: [0, 0, 30, 25, 120, 80],
      stroke: '#ef4444',
      strokeWidth: 4,
      tension: 0.4,
    };

    addCanvasObject(doc, stroke, LOCAL_ORIGIN);
    updateCanvasObject(doc, 'draw-1', { strokeWidth: 8 }, LOCAL_ORIGIN);

    const restored = new Y.Doc();
    Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));

    const snap = getBoardSnapshot(restored);
    const restoredStroke = snap.objects['draw-1'] as DrawCanvasObject;
    expect(restoredStroke.type).toBe('draw');
    expect(restoredStroke.points).toEqual([0, 0, 30, 25, 120, 80]);
    expect(restoredStroke.stroke).toBe('#ef4444');
    expect(restoredStroke.strokeWidth).toBe(8);
  });
});
