import React, { useEffect, useCallback, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useCanvasState } from './useCanvasState';
import { useCollaboration } from './useCollaboration';
import { CanvasRenderer } from './components/CanvasRenderer';
import { CanvasToolbar } from './components/CanvasToolbar';
import { AssetLibraryModal } from './components/AssetLibraryModal';
import { CanvasObject, CanvasTool, Point } from './types';
import { Link } from '../router';
import { Board, BoardMember, CollaborationTokenResponse } from '../api/types';
import {
  AssetResponse,
  attachAssetToBoard,
  uploadAndAttachAsset,
} from '../api/assets';
import { setCachedAssetUrl } from './assetResolver';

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
    removeObjects,
    reorderLayer,
    selectObjects,
    toggleSelectObject,
    clearSelection,
    setViewport,
    setSettings,
    setActiveTool,
    undo,
    redo,
  } = useCanvasState();

  const {
    status: collabStatus,
    isReadOnly,
    role: collabRole,
    error: collabError,
    reconnect: reconnectCollab,
  } = useCollaboration({
    boardId: board.id,
    doc,
    initialToken: tokenInfo,
  });

  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [drawColor, setDrawColor] = useState<string>('#111827');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(4);
  const [isAssetLibraryOpen, setIsAssetLibraryOpen] = useState<boolean>(false);

  // Shared asset insertion helper (used by both direct upload and Asset Library reuse)
  const insertAssetOnCanvas = useCallback(
    (
      asset: AssetResponse,
      category: 'image' | 'sticker' | 'background',
      dropPosition?: Point
    ) => {
      if (asset.url) {
        setCachedAssetUrl(asset.id, asset.url, asset);
      }

      if (category === 'background') {
        setSettings({ backgroundImageAssetId: asset.id });
        return;
      }

      const posX = dropPosition
        ? dropPosition.x
        : Math.round(-viewport.x / viewport.scale + 150);
      const posY = dropPosition
        ? dropPosition.y
        : Math.round(-viewport.y / viewport.scale + 150);

      const natW = asset.width || 300;
      const natH = asset.height || 200;
      const maxDim = category === 'sticker' ? 140 : 360;
      const scaleRatio = Math.min(1, maxDim / Math.max(natW, natH));
      const width = Math.max(60, Math.round(natW * scaleRatio));
      const height = Math.max(60, Math.round(natH * scaleRatio));

      const isGif = asset.is_animated || asset.content_type === 'image/gif';
      let newObject: CanvasObject;
      if (category === 'sticker') {
        newObject = {
          id: uuidv4(),
          type: 'sticker',
          assetId: asset.id,
          mediaType: 'sticker',
          isAnimated: isGif,
          x: posX,
          y: posY,
          width,
          height,
          rotation: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      } else {
        newObject = {
          id: uuidv4(),
          type: 'image',
          assetId: asset.id,
          mediaType: isGif ? 'gif' : 'image',
          isAnimated: isGif,
          x: posX,
          y: posY,
          width,
          height,
          rotation: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      addObject(newObject, true);
    },
    [viewport, setSettings, addObject]
  );

  // File upload and canvas insertion handler (Phase 11)
  const handleFileUpload = useCallback(
    async (
      file: File,
      category: 'image' | 'sticker' | 'background',
      dropPosition?: Point
    ) => {
      setIsUploading(true);
      setUploadError(null);

      try {
        const asset = await uploadAndAttachAsset(file, board.id, category);
        insertAssetOnCanvas(asset, category, dropPosition);
      } catch (err: unknown) {
        const errorMsg =
          err instanceof Error
            ? err.message
            : 'Upload failed. Please check network connection and try again.';
        setUploadError(errorMsg);
      } finally {
        setIsUploading(false);
      }
    },
    [board.id, insertAssetOnCanvas]
  );

  // Reuse an already-uploaded asset from My Assets library
  const handleReuseUploadedAsset = useCallback(
    async (asset: AssetResponse, category: 'image' | 'sticker' | 'background') => {
      try {
        await attachAssetToBoard(board.id, asset.id);
      } catch {
        // Asset may already be attached to this board
      }
      insertAssetOnCanvas(asset, category);
    },
    [board.id, insertAssetOnCanvas]
  );

  // Drag and drop handler from CanvasRenderer
  const handleDropFiles = useCallback(
    (files: FileList | File[], worldPos: Point) => {
      const fileList = Array.from(files);
      fileList.forEach((file, index) => {
        // Offset multiple dropped files slightly
        const targetPos: Point = {
          x: worldPos.x + index * 30,
          y: worldPos.y + index * 30,
        };
        handleFileUpload(file, 'image', targetPos);
      });
    },
    [handleFileUpload]
  );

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

      // 4b. Ctrl/Cmd + Z / Shift+Z / Y: Undo / Redo (scoped to local Yjs origin)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }

      // 5. Tool Shortcuts (V, H, R, O, T)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'v') setActiveTool('select');
        if (key === 'h') setActiveTool('pan');
        if (key === 'p') setActiveTool('draw');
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
    undo,
    redo,
  ]);

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] w-full bg-gray-100 overflow-hidden">
      {/* Board Top Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center justify-between z-20">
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
              {(collabRole || tokenInfo?.role) && (
                <span className="text-[11px] px-2 py-0.5 bg-blue-100 text-blue-800 font-semibold rounded uppercase">
                  {collabRole || tokenInfo?.role}
                </span>
              )}
              {isReadOnly && (
                <span className="text-[11px] px-2 py-0.5 bg-amber-100 text-amber-800 font-semibold rounded uppercase">
                  View Only
                </span>
              )}
              {/* Live Sync Status Indicator (Phase 13) */}
              <span
                data-testid="collab-status"
                className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full font-medium ${
                  collabStatus === 'synced'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : collabStatus === 'connecting' || collabStatus === 'connected'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : collabStatus === 'error'
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-gray-100 text-gray-600 border border-gray-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    collabStatus === 'synced'
                      ? 'bg-emerald-500'
                      : collabStatus === 'connecting' || collabStatus === 'connected'
                      ? 'bg-amber-500 animate-pulse'
                      : collabStatus === 'error'
                      ? 'bg-red-500'
                      : 'bg-gray-400'
                  }`}
                />
                {collabStatus === 'synced'
                  ? 'Synced'
                  : collabStatus === 'connecting'
                  ? 'Connecting...'
                  : collabStatus === 'connected'
                  ? 'Syncing...'
                  : collabStatus === 'error'
                  ? 'Sync Error'
                  : 'Disconnected'}
              </span>
              {(collabStatus === 'disconnected' || collabStatus === 'error') && (
                <button
                  type="button"
                  onClick={reconnectCollab}
                  className="text-[11px] px-2 py-0.5 bg-blue-600 text-white rounded hover:bg-blue-700 font-medium"
                >
                  Reconnect
                </button>
              )}
            </div>
            <p className="text-[11px] text-gray-400">
              Live Collaborative Canvas (Phase 13) • Hocuspocus Yjs Sync
            </p>
          </div>
        </div>

        {/* Member Avatars */}
        <div className="flex items-center space-x-2">
          <div className="flex -space-x-1.5 overflow-hidden">
            {(Array.isArray(members) ? members : []).slice(0, 5).map((m) => (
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

      {/* Collaboration & Upload Error Banners */}
      {collabError && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-900 z-20">
          <div className="flex items-center gap-2">
            <span>🔌</span>
            <span>Collaboration sync notice: {collabError}</span>
          </div>
          <button
            type="button"
            onClick={reconnectCollab}
            className="text-amber-800 hover:text-amber-950 font-semibold underline px-2"
          >
            Retry Connection
          </button>
        </div>
      )}
      {uploadError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 flex items-center justify-between text-xs text-red-800 z-20">
          <div className="flex items-center gap-2">
            <span>⚠️</span>
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-red-500 hover:text-red-800 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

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
        onUploadFile={handleFileUpload}
        isUploading={isUploading}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        drawColor={drawColor}
        drawStrokeWidth={drawStrokeWidth}
        onSetDrawColor={setDrawColor}
        onSetDrawStrokeWidth={setDrawStrokeWidth}
        onOpenAssetLibrary={() => setIsAssetLibraryOpen(true)}
      />

      {/* Main Konva Canvas Viewport with Drag & Drop */}
      <div className="flex-1 relative w-full h-full">
        <CanvasRenderer
          objects={objects}
          layers={layers}
          settings={settings}
          viewport={viewport}
          selectedIds={selectedIds}
          activeTool={activeTool}
          drawColor={drawColor}
          drawStrokeWidth={drawStrokeWidth}
          onUpdateObject={updateObject}
          onAddObject={addObject}
          onSelectObjects={selectObjects}
          onToggleSelectObject={toggleSelectObject}
          onClearSelection={clearSelection}
          onSetViewport={setViewport}
          onSetActiveTool={setActiveTool}
          onDropFiles={handleDropFiles}
        />
      </div>

      {/* Uploaded Media Library Modal */}
      <AssetLibraryModal
        isOpen={isAssetLibraryOpen}
        onClose={() => setIsAssetLibraryOpen(false)}
        onInsertAsset={handleReuseUploadedAsset}
      />
    </div>
  );
};
