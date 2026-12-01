/**
 * Frontend Yjs Document Adapter & Schema Contract (Phase 12).
 *
 * Mirrors the canonical backend Yjs schema (`apps/collaboration/src/schema.ts`):
 * - 'meta': Y.Map containing schema version and document metadata
 * - 'objects': Y.Map<string, Y.Map<unknown>> keyed by object ID for granular CRDT updates
 * - 'settings': Y.Map<unknown> containing board canvas configuration (background, grid, etc.)
 * - 'layers': Y.Array<string> containing object IDs in z-order
 *
 * UI-only transient state (selection, active tool, viewport pan/zoom, awareness)
 * is intentionally kept outside Y.Doc.
 */

import * as Y from 'yjs';
import {
  CanvasObject,
  CanvasSettings,
  LayerAction,
} from './types';

export const SCHEMA_VERSION = 1;
export const LOCAL_ORIGIN = 'whiteboard-local';
export const INIT_ORIGIN = 'whiteboard-init';

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  backgroundColor: '#ffffff',
  gridEnabled: true,
  gridSize: 25,
};

export interface BoardSnapshot {
  schemaVersion: number;
  objects: Record<string, CanvasObject>;
  settings: CanvasSettings;
  layers: string[];
}

export function getMetaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('meta');
}

export function getObjectsMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('objects');
}

export function getSettingsMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('settings');
}

export function getLayersArray(doc: Y.Doc): Y.Array<string> {
  return doc.getArray<string>('layers');
}

/**
 * Initializes a new or empty Yjs document with default whiteboard schema metadata and settings.
 */
export function initializeBoardDoc(
  doc: Y.Doc,
  defaultSettings: CanvasSettings = DEFAULT_CANVAS_SETTINGS,
  origin: unknown = INIT_ORIGIN
): void {
  doc.transact(() => {
    const meta = getMetaMap(doc);
    if (!meta.has('version')) {
      meta.set('version', SCHEMA_VERSION);
      meta.set('initializedAt', new Date().toISOString());
    }

    const settings = getSettingsMap(doc);
    for (const [key, value] of Object.entries(defaultSettings)) {
      if (!settings.has(key) && value !== undefined) {
        settings.set(key, value);
      }
    }
  }, origin);
}

/**
 * Adds a canvas object into the Y.Doc using a nested Y.Map for granular field-level CRDT merging,
 * and appends its ID to the shared layers array if not already present.
 */
export function addCanvasObject(
  doc: Y.Doc,
  obj: CanvasObject,
  origin: unknown = LOCAL_ORIGIN
): void {
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    const objMap = new Y.Map<unknown>();
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        objMap.set(key, value);
      }
    }
    objects.set(obj.id, objMap);

    const layers = getLayersArray(doc);
    const currentLayers = layers.toArray();
    if (!currentLayers.includes(obj.id)) {
      layers.push([obj.id]);
    }
  }, origin);
}

/**
 * Updates properties of an existing canvas object in the Y.Doc.
 */
export function updateCanvasObject(
  doc: Y.Doc,
  id: string,
  patch: Partial<CanvasObject>,
  origin: unknown = LOCAL_ORIGIN
): boolean {
  let updated = false;
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    const target = objects.get(id);
    if (!target) return;

    const fullPatch: Record<string, unknown> = {
      ...patch,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    };

    if (target instanceof Y.Map) {
      for (const [key, value] of Object.entries(fullPatch)) {
        if (value === undefined) {
          target.delete(key);
        } else {
          target.set(key, value);
        }
      }
      updated = true;
    } else if (typeof target === 'object' && target !== null) {
      objects.set(id, { ...(target as Record<string, unknown>), ...fullPatch });
      updated = true;
    }
  }, origin);
  return updated;
}

/**
 * Batch updates multiple canvas objects inside a single atomic Yjs transaction.
 */
export function updateCanvasObjects(
  doc: Y.Doc,
  patches: Record<string, Partial<CanvasObject>>,
  origin: unknown = LOCAL_ORIGIN
): boolean {
  let anyUpdated = false;
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    const now = new Date().toISOString();

    for (const [id, patch] of Object.entries(patches)) {
      const target = objects.get(id);
      if (!target) continue;

      const fullPatch: Record<string, unknown> = {
        ...patch,
        updatedAt: patch.updatedAt ?? now,
      };

      if (target instanceof Y.Map) {
        for (const [key, value] of Object.entries(fullPatch)) {
          if (value === undefined) {
            target.delete(key);
          } else {
            target.set(key, value);
          }
        }
        anyUpdated = true;
      } else if (typeof target === 'object' && target !== null) {
        objects.set(id, { ...(target as Record<string, unknown>), ...fullPatch });
        anyUpdated = true;
      }
    }
  }, origin);
  return anyUpdated;
}

/**
 * Removes one or more canvas objects from the Y.Doc and prunes them from layers.
 */
export function removeCanvasObjects(
  doc: Y.Doc,
  ids: string[],
  origin: unknown = LOCAL_ORIGIN
): boolean {
  if (ids.length === 0) return false;
  let removedAny = false;
  const toRemove = new Set(ids);

  doc.transact(() => {
    const objects = getObjectsMap(doc);
    for (const id of toRemove) {
      if (objects.has(id)) {
        objects.delete(id);
        removedAny = true;
      }
    }

    const layers = getLayersArray(doc);
    const current = layers.toArray();
    // Delete from back to front to preserve indices
    for (let i = current.length - 1; i >= 0; i--) {
      if (toRemove.has(current[i])) {
        layers.delete(i, 1);
      }
    }
  }, origin);

  return removedAny;
}

/**
 * Reorders an object within the shared layers Y.Array.
 */
export function reorderLayerInDoc(
  doc: Y.Doc,
  id: string,
  action: LayerAction,
  origin: unknown = LOCAL_ORIGIN
): boolean {
  let reordered = false;
  doc.transact(() => {
    const layers = getLayersArray(doc);
    const current = layers.toArray();
    const index = current.indexOf(id);
    if (index === -1) return;

    const next = [...current];

    switch (action) {
      case 'bringToFront': {
        if (index === next.length - 1) return;
        next.splice(index, 1);
        next.push(id);
        break;
      }
      case 'sendToBack': {
        if (index === 0) return;
        next.splice(index, 1);
        next.unshift(id);
        break;
      }
      case 'bringForward': {
        if (index === next.length - 1) return;
        next[index] = next[index + 1];
        next[index + 1] = id;
        break;
      }
      case 'sendBackward': {
        if (index === 0) return;
        next[index] = next[index - 1];
        next[index - 1] = id;
        break;
      }
      default:
        return;
    }

    layers.delete(0, layers.length);
    if (next.length > 0) {
      layers.push(next);
    }
    reordered = true;
  }, origin);

  return reordered;
}

/**
 * Updates one or more canvas settings in the Y.Doc.
 */
export function setBoardSettings(
  doc: Y.Doc,
  settingsPatch: Partial<CanvasSettings>,
  origin: unknown = LOCAL_ORIGIN
): void {
  doc.transact(() => {
    const settings = getSettingsMap(doc);
    for (const [key, value] of Object.entries(settingsPatch)) {
      if (value === undefined) {
        settings.delete(key);
      } else {
        settings.set(key, value);
      }
    }
  }, origin);
}

/**
 * Clears all objects and layers from the Y.Doc.
 */
export function resetBoardDoc(
  doc: Y.Doc,
  origin: unknown = LOCAL_ORIGIN
): void {
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    for (const key of Array.from(objects.keys())) {
      objects.delete(key);
    }

    const layers = getLayersArray(doc);
    if (layers.length > 0) {
      layers.delete(0, layers.length);
    }
  }, origin);
}

/**
 * Extracts all canvas objects from the Y.Doc as plain JS records.
 */
export function extractObjectsSnapshot(doc: Y.Doc): Record<string, CanvasObject> {
  const objectsMap = getObjectsMap(doc);
  const result: Record<string, CanvasObject> = {};

  for (const [id, value] of objectsMap.entries()) {
    if (value instanceof Y.Map) {
      result[id] = value.toJSON() as CanvasObject;
    } else if (typeof value === 'object' && value !== null) {
      result[id] = value as CanvasObject;
    }
  }

  return result;
}

/**
 * Extracts canvas settings merged with defaults.
 */
export function extractSettingsSnapshot(
  doc: Y.Doc,
  defaults: CanvasSettings = DEFAULT_CANVAS_SETTINGS
): CanvasSettings {
  const settingsMap = getSettingsMap(doc);
  const raw = settingsMap.toJSON() as Partial<CanvasSettings>;
  return {
    ...defaults,
    ...raw,
  };
}

/**
 * Extracts the ordered layers array from the Y.Doc.
 */
export function extractLayersSnapshot(doc: Y.Doc): string[] {
  return getLayersArray(doc).toArray();
}

/**
 * Extracts a complete plain snapshot of the board document state.
 */
export function getBoardSnapshot(
  doc: Y.Doc,
  defaults: CanvasSettings = DEFAULT_CANVAS_SETTINGS
): BoardSnapshot {
  const meta = getMetaMap(doc);
  const version = (meta.get('version') as number) || SCHEMA_VERSION;

  return {
    schemaVersion: version,
    objects: extractObjectsSnapshot(doc),
    settings: extractSettingsSnapshot(doc, defaults),
    layers: extractLayersSnapshot(doc),
  };
}

/**
 * Creates a Yjs UndoManager scoped strictly to the local client's transaction origin,
 * ensuring remote collaborator edits are never undone by local Ctrl+Z.
 */
export function createBoardUndoManager(
  doc: Y.Doc,
  localOrigin: unknown = LOCAL_ORIGIN
): Y.UndoManager {
  return new Y.UndoManager(
    [getObjectsMap(doc), getSettingsMap(doc), getLayersArray(doc)],
    {
      trackedOrigins: new Set([localOrigin]),
      captureTimeout: 500,
    }
  );
}
