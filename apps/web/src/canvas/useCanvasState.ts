/**
 * In-memory state management hook for single-user Whiteboard Canvas (Phase 10).
 *
 * Implements pure state operations for objects, layers, selection, viewport, and tools.
 * Keep state adapter clean and decoupled so it can be swapped with Yjs CRDT in Phase 12.
 */

import { useState, useCallback } from 'react';
import {
  CanvasObject,
  CanvasSettings,
  CanvasTool,
  LayerAction,
  ViewportState,
} from './types';

export interface CanvasState {
  objects: Record<string, CanvasObject>;
  layers: string[];
  settings: CanvasSettings;
  viewport: ViewportState;
  selectedIds: string[];
  activeTool: CanvasTool;
}

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  backgroundColor: '#ffffff',
  gridEnabled: true,
  gridSize: 25,
};

export const DEFAULT_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  scale: 1,
};

export function useCanvasState(initialState?: Partial<CanvasState>) {
  const [objects, setObjects] = useState<Record<string, CanvasObject>>(
    initialState?.objects || {}
  );
  const [layers, setLayers] = useState<string[]>(initialState?.layers || []);
  const [settings, setSettingsState] = useState<CanvasSettings>(
    initialState?.settings || DEFAULT_CANVAS_SETTINGS
  );
  const [viewport, setViewportState] = useState<ViewportState>(
    initialState?.viewport || DEFAULT_VIEWPORT
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialState?.selectedIds || []
  );
  const [activeTool, setActiveTool] = useState<CanvasTool>(
    initialState?.activeTool || 'select'
  );

  /**
   * Adds an object to canvas and appends it to layers.
   */
  const addObject = useCallback((obj: CanvasObject, autoSelect = true) => {
    setObjects((prev) => ({ ...prev, [obj.id]: obj }));
    setLayers((prev) => (prev.includes(obj.id) ? prev : [...prev, obj.id]));
    if (autoSelect) {
      setSelectedIds([obj.id]);
    }
  }, []);

  /**
   * Updates one object's properties immutably.
   */
  const updateObject = useCallback((id: string, patch: Partial<CanvasObject>) => {
    setObjects((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      return {
        ...prev,
        [id]: { ...existing, ...patch, updatedAt: new Date().toISOString() } as CanvasObject,
      };
    });
  }, []);

  /**
   * Updates multiple objects in a batch (e.g. dragging a multi-selection).
   */
  const updateObjects = useCallback((patches: Record<string, Partial<CanvasObject>>) => {
    setObjects((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [id, patch] of Object.entries(patches)) {
        if (next[id]) {
          next[id] = { ...next[id], ...patch, updatedAt: new Date().toISOString() } as CanvasObject;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  /**
   * Removes objects by IDs and prunes from layers and selection.
   */
  const removeObjects = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const toRemove = new Set(ids);

    setObjects((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        delete next[id];
      }
      return next;
    });

    setLayers((prev) => prev.filter((id) => !toRemove.has(id)));
    setSelectedIds((prev) => prev.filter((id) => !toRemove.has(id)));
  }, []);

  /**
   * Reorders an object in the layer z-index sequence.
   */
  const reorderLayer = useCallback((id: string, action: LayerAction) => {
    setLayers((prev) => {
      const index = prev.indexOf(id);
      if (index === -1) return prev;

      const next = [...prev];

      switch (action) {
        case 'bringToFront': {
          if (index === next.length - 1) return prev;
          next.splice(index, 1);
          next.push(id);
          return next;
        }
        case 'sendToBack': {
          if (index === 0) return prev;
          next.splice(index, 1);
          next.unshift(id);
          return next;
        }
        case 'bringForward': {
          if (index === next.length - 1) return prev;
          next[index] = next[index + 1];
          next[index + 1] = id;
          return next;
        }
        case 'sendBackward': {
          if (index === 0) return prev;
          next[index] = next[index - 1];
          next[index - 1] = id;
          return next;
        }
        default:
          return prev;
      }
    });
  }, []);

  /**
   * Selects objects explicitly.
   */
  const selectObjects = useCallback((ids: string[]) => {
    setSelectedIds(ids);
  }, []);

  /**
   * Toggles an object in/out of current selection (for Shift+Click).
   */
  const toggleSelectObject = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((existingId) => existingId !== id);
      } else {
        return [...prev, id];
      }
    });
  }, []);

  /**
   * Deselects all objects.
   */
  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  /**
   * Updates viewport (pan position, zoom scale).
   */
  const setViewport = useCallback((patch: Partial<ViewportState>) => {
    setViewportState((prev) => ({ ...prev, ...patch }));
  }, []);

  /**
   * Updates canvas settings (background color, grid toggle).
   */
  const setSettings = useCallback((patch: Partial<CanvasSettings>) => {
    setSettingsState((prev) => ({ ...prev, ...patch }));
  }, []);

  /**
   * Clears all objects and layers.
   */
  const resetCanvas = useCallback(() => {
    setObjects({});
    setLayers([]);
    setSelectedIds([]);
  }, []);

  return {
    objects,
    layers,
    settings,
    viewport,
    selectedIds,
    activeTool,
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
  };
}

export type UseCanvasStateReturn = ReturnType<typeof useCanvasState>;
