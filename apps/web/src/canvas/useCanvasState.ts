/**
 * Yjs-backed state management hook for Whiteboard Canvas (Phase 12).
 *
 * Replaces the Phase 10 in-memory reducer with a canonical Y.Doc CRDT adapter:
 * - Persisted board state (objects, settings, layers) lives in Y.Doc collections
 *   matching `apps/collaboration/src/schema.ts`.
 * - Local mutations are tagged with `LOCAL_ORIGIN` so Y.UndoManager undoes/redoes
 *   only local changes.
 * - Transient UI state (selection, active tool, viewport pan/zoom) remains local
 *   React state outside Y.Doc.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import * as Y from 'yjs';
import {
  CanvasObject,
  CanvasSettings,
  CanvasTool,
  LayerAction,
  ViewportState,
} from './types';
import {
  DEFAULT_CANVAS_SETTINGS,
  INIT_ORIGIN,
  LOCAL_ORIGIN,
  addCanvasObject,
  createBoardUndoManager,
  extractLayersSnapshot,
  extractObjectsSnapshot,
  extractSettingsSnapshot,
  getLayersArray,
  getObjectsMap,
  getSettingsMap,
  initializeBoardDoc,
  removeCanvasObjects,
  reorderLayerInDoc,
  resetBoardDoc,
  setBoardSettings,
  updateCanvasObject,
  updateCanvasObjects,
} from './yjsDoc';

export { DEFAULT_CANVAS_SETTINGS };

export interface CanvasState {
  objects: Record<string, CanvasObject>;
  layers: string[];
  settings: CanvasSettings;
  viewport: ViewportState;
  selectedIds: string[];
  activeTool: CanvasTool;
}

export interface UseCanvasStateOptions {
  /** Optional external Y.Doc (e.g., for Hocuspocus provider in Phase 13 or tests). */
  doc?: Y.Doc;
  /** Transaction origin tag for local mutations (defaults to LOCAL_ORIGIN). */
  localOrigin?: unknown;
}

export const DEFAULT_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  scale: 1,
};

export function useCanvasState(
  initialState?: Partial<CanvasState>,
  options?: UseCanvasStateOptions
) {
  const localOrigin = options?.localOrigin ?? LOCAL_ORIGIN;

  // Hold stable Y.Doc and UndoManager instances across renders
  const docRef = useRef<Y.Doc | null>(null);
  if (!docRef.current) {
    const doc = options?.doc ?? new Y.Doc();
    initializeBoardDoc(
      doc,
      initialState?.settings || DEFAULT_CANVAS_SETTINGS,
      INIT_ORIGIN
    );

    if (initialState?.objects) {
      for (const obj of Object.values(initialState.objects)) {
        addCanvasObject(doc, obj, INIT_ORIGIN);
      }
    }
    if (initialState?.layers && initialState.layers.length > 0) {
      doc.transact(() => {
        const layersArr = getLayersArray(doc);
        layersArr.delete(0, layersArr.length);
        layersArr.push(initialState.layers!);
      }, INIT_ORIGIN);
    }

    docRef.current = doc;
  } else if (options?.doc && docRef.current !== options.doc) {
    docRef.current = options.doc;
    initializeBoardDoc(docRef.current, DEFAULT_CANVAS_SETTINGS, INIT_ORIGIN);
  }

  const doc = docRef.current;

  const undoManagerRef = useRef<Y.UndoManager | null>(null);
  if (!undoManagerRef.current) {
    undoManagerRef.current = createBoardUndoManager(doc, localOrigin);
  }

  // React state projections synchronized from Y.Doc
  const [objects, setObjects] = useState<Record<string, CanvasObject>>(() =>
    extractObjectsSnapshot(doc)
  );
  const [layers, setLayers] = useState<string[]>(() => extractLayersSnapshot(doc));
  const [settings, setSettingsState] = useState<CanvasSettings>(() =>
    extractSettingsSnapshot(doc, DEFAULT_CANVAS_SETTINGS)
  );
  const [canUndo, setCanUndo] = useState<boolean>(
    () => undoManagerRef.current?.canUndo() ?? false
  );
  const [canRedo, setCanRedo] = useState<boolean>(
    () => undoManagerRef.current?.canRedo() ?? false
  );

  // Transient UI state kept strictly outside Y.Doc
  const [viewport, setViewportState] = useState<ViewportState>(
    initialState?.viewport || DEFAULT_VIEWPORT
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialState?.selectedIds || []
  );
  const [activeTool, setActiveTool] = useState<CanvasTool>(
    initialState?.activeTool || 'select'
  );

  // Subscribe to Y.Doc collections and UndoManager stack changes
  useEffect(() => {
    const objectsMap = getObjectsMap(doc);
    const settingsMap = getSettingsMap(doc);
    const layersArray = getLayersArray(doc);

    // Ensure UndoManager tracks the current doc
    if (!undoManagerRef.current) {
      undoManagerRef.current = createBoardUndoManager(doc, localOrigin);
    }
    const undoManager = undoManagerRef.current;

    const syncObjects = () => {
      const nextObjects = extractObjectsSnapshot(doc);
      setObjects(nextObjects);
      // Prune deleted object IDs from local selection
      setSelectedIds((prev) => {
        const filtered = prev.filter((id) => Boolean(nextObjects[id]));
        return filtered.length === prev.length ? prev : filtered;
      });
    };

    const syncLayers = () => {
      setLayers(extractLayersSnapshot(doc));
    };

    const syncSettings = () => {
      setSettingsState(extractSettingsSnapshot(doc, DEFAULT_CANVAS_SETTINGS));
    };

    const syncUndoState = () => {
      setCanUndo(undoManager.canUndo());
      setCanRedo(undoManager.canRedo());
    };

    // Initial sync
    syncObjects();
    syncLayers();
    syncSettings();
    syncUndoState();

    objectsMap.observeDeep(syncObjects);
    layersArray.observe(syncLayers);
    settingsMap.observe(syncSettings);

    undoManager.on('stack-item-added', syncUndoState);
    undoManager.on('stack-item-popped', syncUndoState);
    undoManager.on('stack-cleared', syncUndoState);

    return () => {
      objectsMap.unobserveDeep(syncObjects);
      layersArray.unobserve(syncLayers);
      settingsMap.unobserve(syncSettings);
      undoManager.off('stack-item-added', syncUndoState);
      undoManager.off('stack-item-popped', syncUndoState);
      undoManager.off('stack-cleared', syncUndoState);
      undoManager.destroy();
      undoManagerRef.current = null;
    };
  }, [doc, localOrigin]);

  /**
   * Adds an object to Y.Doc and appends it to shared layers.
   */
  const addObject = useCallback(
    (obj: CanvasObject, autoSelect = true) => {
      addCanvasObject(doc, obj, localOrigin);
      if (autoSelect) {
        setSelectedIds([obj.id]);
      }
    },
    [doc, localOrigin]
  );

  /**
   * Updates one object's properties in Y.Doc.
   */
  const updateObject = useCallback(
    (id: string, patch: Partial<CanvasObject>) => {
      updateCanvasObject(doc, id, patch, localOrigin);
    },
    [doc, localOrigin]
  );

  /**
   * Updates multiple objects in a single atomic Y.Doc transaction.
   */
  const updateObjects = useCallback(
    (patches: Record<string, Partial<CanvasObject>>) => {
      updateCanvasObjects(doc, patches, localOrigin);
    },
    [doc, localOrigin]
  );

  /**
   * Removes objects by IDs from Y.Doc and prunes from layers and selection.
   */
  const removeObjects = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      removeCanvasObjects(doc, ids, localOrigin);
      const toRemove = new Set(ids);
      setSelectedIds((prev) => prev.filter((id) => !toRemove.has(id)));
    },
    [doc, localOrigin]
  );

  /**
   * Reorders an object in the shared Y.Array layer z-index sequence.
   */
  const reorderLayer = useCallback(
    (id: string, action: LayerAction) => {
      reorderLayerInDoc(doc, id, action, localOrigin);
    },
    [doc, localOrigin]
  );

  /**
   * Updates canvas settings (background color, grid toggle, background image) in Y.Doc.
   */
  const setSettings = useCallback(
    (patch: Partial<CanvasSettings>) => {
      setBoardSettings(doc, patch, localOrigin);
    },
    [doc, localOrigin]
  );

  /**
   * Clears all objects and layers from Y.Doc.
   */
  const resetCanvas = useCallback(() => {
    resetBoardDoc(doc, localOrigin);
    setSelectedIds([]);
  }, [doc, localOrigin]);

  /**
   * Undoes the last local transaction.
   */
  const undo = useCallback(() => {
    undoManagerRef.current?.undo();
  }, []);

  /**
   * Redoes the last undone local transaction.
   */
  const redo = useCallback(() => {
    undoManagerRef.current?.redo();
  }, []);

  // Transient UI state mutators (outside Y.Doc)
  const selectObjects = useCallback((ids: string[]) => {
    setSelectedIds(ids);
  }, []);

  const toggleSelectObject = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((existingId) => existingId !== id);
      }
      return [...prev, id];
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const setViewport = useCallback((patch: Partial<ViewportState>) => {
    setViewportState((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    doc,
    objects,
    layers,
    settings,
    viewport,
    selectedIds,
    activeTool,
    canUndo,
    canRedo,
    addObject,
    updateObject,
    updateObjects,
    removeObjects,
    reorderLayer,
    selectObjects,
    toggleSelectObject,
    clearSelection,
    setViewport,
    setSettings,
    setActiveTool,
    resetCanvas,
    undo,
    redo,
  };
}

export type UseCanvasStateReturn = ReturnType<typeof useCanvasState>;
