import React, { useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useCanvasState } from './useCanvasState';
import { CanvasRenderer } from './components/CanvasRenderer';
import { CanvasToolbar } from './components/CanvasToolbar';
import { CanvasObject, CanvasTool } from './types';
import { Link } from '../router';
import { Board, BoardMember, CollaborationTokenResponse } from '../api/types';

export interface WhiteboardCanvasProps {
  board: Board;
  members?: BoardMember[];
  tokenInfo?: CollaborationTokenResponse | null;
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  board,
  members = [],
  tokenInfo,
}) => {
  const {
    objects,
    layers,
    settings,
    viewport,
    selectedIds,
    activeTool,
    addObject,
    updateObject,
    removeObjects,
    reorderLayer,
    selectObjects,
    toggleSelectObject,
    clearSelection,
    setViewport,
    setSettings,
    setActiveTool,
  } = useCanvasState();

  // Duplicate selected objects with offset
  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const newSelectedIds: string[] = [];

    for (const id of selectedIds) {
      const orig = objects[id];
      if (!orig) continue;

      const newId = uuidv4();
      const duplicated: CanvasObject = {
        ...orig,
        id: newId,
        x: orig.x + 25,
        y: orig.y + 25,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addObject(duplicated, false);
      newSelectedIds.push(newId);
    }

    selectObjects(newSelectedIds);
  }, [selectedIds, objects, addObject, selectObjects]);

  // Global keyboard shortcuts (Delete, Duplicate, Escape, Select All, Layer reorder)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }

      // 1. Delete / Backspace: Remove selected objects
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          removeObjects(selectedIds);
        }
      }

      // 2. Escape: Deselect all & switch to select tool
      if (e.key === 'Escape') {
        clearSelection();
        setActiveTool('select');
      }

      // 3. Ctrl/Cmd + A: Select all
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectObjects(Object.keys(objects));
      }

      // 4. Ctrl/Cmd + D: Duplicate selected
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      }

      // 5. Tool Shortcuts (V, H, R, O, T)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'v') setActiveTool('select');
        if (key === 'h') setActiveTool('pan');
        if (key === 'r') setActiveTool('rectangle');
        if (key === 'o') setActiveTool('circle');
        if (key === 't') setActiveTool('text');
        if (key === 'l') setActiveTool('line');
        if (key === 'a') setActiveTool('arrow');
      }

      // 6. Layer ordering shortcuts: [ and ]
      if (selectedIds.length === 1) {
        const id = selectedIds[0];
        if (e.key === '[') {
          if (e.shiftKey) reorderLayer(id, 'sendToBack');
          else reorderLayer(id, 'sendBackward');
        }
        if (e.key === ']') {
          if (e.shiftKey) reorderLayer(id, 'bringToFront');
          else reorderLayer(id, 'bringForward');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedIds,
    objects,
    removeObjects,
    clearSelection,
    selectObjects,
    handleDuplicateSelected,
    setActiveTool,
    reorderLayer,
  ]);

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] w-full bg-gray-100 overflow-hidden">
      {/* Board Top Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-2.5 flex items-center justify-between z-20">
        <div className="flex items-center space-x-3">
          <Link
            to="/dashboard"
            className="p-1 text-gray-500 hover:text-gray-800 rounded hover:bg-gray-100 font-bold"
            title="Back to Dashboard"
          >
            ←
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-gray-900 leading-tight">
                {board.title}
              </h1>
              {tokenInfo && (
                <span className="text-[11px] px-2 py-0.5 bg-blue-100 text-blue-800 font-semibold rounded uppercase">
                  {tokenInfo.role}
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-400">
              Single-User Canvas (Phase 10) • Local in-memory state
            </p>
          </div>
        </div>

        {/* Member Avatars */}
        <div className="flex items-center space-x-2">
          <div className="flex -space-x-1.5 overflow-hidden">
            {members.slice(0, 5).map((m) => (
              <div
                key={m.id}
                title={`${m.display_name || m.user_id} (${m.role})`}
                className="w-7 h-7 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-semibold border-2 border-white uppercase"
              >
                {(m.display_name || 'U').charAt(0)}
              </div>
            ))}
          </div>
          <span className="text-xs text-gray-500 hidden sm:inline">
            {Object.keys(objects).length} {Object.keys(objects).length === 1 ? 'object' : 'objects'}
          </span>
        </div>
      </div>

      {/* Canvas Interactive Toolbar */}
      <CanvasToolbar
        activeTool={activeTool}
        selectedIds={selectedIds}
        objects={objects}
        settings={settings}
        viewport={viewport}
        onSelectTool={(tool: CanvasTool) => setActiveTool(tool)}
        onUpdateObject={updateObject}
        onRemoveObjects={removeObjects}
        onReorderLayer={reorderLayer}
        onSetSettings={setSettings}
        onSetViewport={setViewport}
        onDuplicateSelected={handleDuplicateSelected}
      />

      {/* Main Konva Canvas Viewport */}
      <div className="flex-1 relative w-full h-full">
        <CanvasRenderer
          objects={objects}
          layers={layers}
          settings={settings}
          viewport={viewport}
          selectedIds={selectedIds}
          activeTool={activeTool}
          onUpdateObject={updateObject}
          onAddObject={addObject}
          onSelectObjects={selectObjects}
          onToggleSelectObject={toggleSelectObject}
          onClearSelection={clearSelection}
          onSetViewport={setViewport}
          onSetActiveTool={setActiveTool}
        />
      </div>
    </div>
  );
};
