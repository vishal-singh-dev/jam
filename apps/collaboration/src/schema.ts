/**
 * Canonical Yjs Whiteboard Schema and Manipulation Helpers (Phase 8).
 *
 * Implements the shared document structure:
 * - 'meta': Y.Map containing schema version and document metadata
 * - 'objects': Y.Map<string, Y.Map | CanvasObject> keyed by unique object ID
 * - 'settings': Y.Map containing board canvas configuration (background, grid, etc.)
 * - 'layers': Y.Array<string> containing object IDs in z-order
 */

import * as Y from 'yjs';

export const SCHEMA_VERSION = 1;

export type CanvasObjectType = 'text' | 'shape' | 'sticker' | 'image' | 'draw';

export interface BaseCanvasObject {
  id: string;
  type: CanvasObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity?: number;
  zIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TextCanvasObject extends BaseCanvasObject {
  type: 'text';
  content: string;
  fontFamily: string;
  fontSize: number;
  fill: string;
  textAlign?: 'left' | 'center' | 'right';
  fontStyle?: 'normal' | 'italic' | 'bold';
}

export type ShapeKind = 'rectangle' | 'circle' | 'line' | 'star' | 'arrow';

export interface ShapeCanvasObject extends BaseCanvasObject {
  type: 'shape';
  shapeType: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface StickerCanvasObject extends BaseCanvasObject {
  type: 'sticker';
  assetId: string;
  mediaType: 'sticker';
  isAnimated?: boolean;
}

export interface ImageCanvasObject extends BaseCanvasObject {
  type: 'image';
  assetId: string;
  mediaType: 'image' | 'gif';
  isAnimated?: boolean;
}

export interface DrawCanvasObject extends BaseCanvasObject {
  type: 'draw';
  points: number[];
  stroke: string;
  strokeWidth: number;
  tension?: number;
}

export type CanvasObject =
  | TextCanvasObject
  | ShapeCanvasObject
  | StickerCanvasObject
  | ImageCanvasObject
  | DrawCanvasObject;

export interface CanvasSettings {
  backgroundColor?: string;
  gridEnabled?: boolean;
  width?: number;
  height?: number;
  backgroundImageAssetId?: string;
}

export interface BoardSnapshot {
  schemaVersion: number;
  objects: Record<string, CanvasObject>;
  settings: CanvasSettings;
  layers: string[];
}

/**
 * Get or initialize the 'meta' Y.Map on a document.
 */
export function getMetaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('meta');
}

/**
 * Get the 'objects' Y.Map on a document.
 */
export function getObjectsMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('objects');
}

/**
 * Get the 'settings' Y.Map on a document.
 */
export function getSettingsMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap('settings');
}

/**
 * Get the 'layers' Y.Array on a document.
 */
export function getLayersArray(doc: Y.Doc): Y.Array<string> {
  return doc.getArray<string>('layers');
}

/**
 * Initializes a new or empty Yjs document with default whiteboard schema.
 */
export function initializeBoardDoc(
  doc: Y.Doc,
  defaultSettings: CanvasSettings = { backgroundColor: '#ffffff', gridEnabled: true },
  origin?: unknown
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
 * Adds a canvas object into the document using a nested Y.Map for granular CRDT field updates,
 * and appends its ID to the layers array if not present.
 */
export function addCanvasObject(doc: Y.Doc, obj: CanvasObject, origin?: unknown): void {
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    const objMap = new Y.Map();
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
 * Updates properties of an existing canvas object in the document.
 */
export function updateCanvasObject(
  doc: Y.Doc,
  id: string,
  patch: Partial<CanvasObject>,
  origin?: unknown
): boolean {
  let updated = false;
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    const target = objects.get(id);
    if (!target) return;

    if (target instanceof Y.Map) {
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) {
          target.delete(key);
        } else {
          target.set(key, value);
        }
      }
      updated = true;
    } else if (typeof target === 'object' && target !== null) {
      objects.set(id, { ...(target as Record<string, unknown>), ...patch });
      updated = true;
    }
  }, origin);
  return updated;
}

/**
 * Removes a canvas object from the document and strips it from layers.
 */
export function removeCanvasObject(doc: Y.Doc, id: string, origin?: unknown): boolean {
  let removed = false;
  doc.transact(() => {
    const objects = getObjectsMap(doc);
    if (objects.has(id)) {
      objects.delete(id);
      removed = true;
    }

    const layers = getLayersArray(doc);
    const current = layers.toArray();
    const index = current.indexOf(id);
    if (index !== -1) {
      layers.delete(index, 1);
    }
  }, origin);
  return removed;
}

/**
 * Reorders the layers array to match the provided order.
 */
export function reorderLayers(doc: Y.Doc, newOrder: string[], origin?: unknown): void {
  doc.transact(() => {
    const layers = getLayersArray(doc);
    layers.delete(0, layers.length);
    if (newOrder.length > 0) {
      layers.push(newOrder);
    }
  }, origin);
}

/**
 * Sets one or more canvas settings.
 */
export function setBoardSettings(
  doc: Y.Doc,
  settingsPatch: Partial<CanvasSettings>,
  origin?: unknown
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
 * Retrieves a canvas object by ID as a plain JavaScript object.
 */
export function getCanvasObject(doc: Y.Doc, id: string): CanvasObject | null {
  const objects = getObjectsMap(doc);
  const target = objects.get(id);
  if (!target) return null;
  if (target instanceof Y.Map) {
    return target.toJSON() as CanvasObject;
  }
  return target as CanvasObject;
}

/**
 * Extracts a complete plain snapshot of the board document state.
 */
export function getBoardSnapshot(doc: Y.Doc): BoardSnapshot {
  const meta = getMetaMap(doc);
  const version = (meta.get('version') as number) || SCHEMA_VERSION;

  const objectsMap = getObjectsMap(doc);
  const objects: Record<string, CanvasObject> = {};
  for (const [id, value] of objectsMap.entries()) {
    if (value instanceof Y.Map) {
      objects[id] = value.toJSON() as CanvasObject;
    } else if (typeof value === 'object' && value !== null) {
      objects[id] = value as CanvasObject;
    }
  }

  const settingsMap = getSettingsMap(doc);
  const settings = settingsMap.toJSON() as CanvasSettings;

  const layersArray = getLayersArray(doc);
  const layers = layersArray.toArray();

  return {
    schemaVersion: version,
    objects,
    settings,
    layers,
  };
}
