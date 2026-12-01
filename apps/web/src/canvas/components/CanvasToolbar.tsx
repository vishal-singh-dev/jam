import React, { useRef } from 'react';
import {
  CanvasObject,
  CanvasSettings,
  CanvasTool,
  DrawCanvasObject,
  LayerAction,
  ShapeCanvasObject,
  TextCanvasObject,
  ViewportState,
} from '../types';

export interface CanvasToolbarProps {
  activeTool: CanvasTool;
  selectedIds: string[];
  objects: Record<string, CanvasObject>;
  settings: CanvasSettings;
  viewport: ViewportState;
  onSelectTool: (tool: CanvasTool) => void;
  onUpdateObject: (id: string, patch: Partial<CanvasObject>) => void;
  onRemoveObjects: (ids: string[]) => void;
  onReorderLayer: (id: string, action: LayerAction) => void;
  onSetSettings: (patch: Partial<CanvasSettings>) => void;
  onSetViewport: (patch: Partial<ViewportState>) => void;
  onDuplicateSelected: () => void;
  onUploadFile?: (file: File, category: 'image' | 'sticker' | 'background') => Promise<void>;
  isUploading?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  drawColor?: string;
  drawStrokeWidth?: number;
  onSetDrawColor?: (color: string) => void;
  onSetDrawStrokeWidth?: (width: number) => void;
  onOpenAssetLibrary?: () => void;
}

const PRESET_COLORS = [
  '#111827', // Black / Gray 900
  '#ef4444', // Red
  '#f59e0b', // Amber / Orange
  '#10b981', // Emerald / Green
  '#3b82f6', // Blue
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#ffffff', // White
];

const PRESET_BG_COLORS = [
  { label: 'White', value: '#ffffff' },
  { label: 'Warm Gray', value: '#fafaf9' },
  { label: 'Cool Gray', value: '#f8fafc' },
  { label: 'Soft Blue', value: '#f0f9ff' },
  { label: 'Dark Charcoal', value: '#1e293b' },
];

export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
  activeTool,
  selectedIds,
  objects,
  settings,
  viewport,
  onSelectTool,
  onUpdateObject,
  onRemoveObjects,
  onReorderLayer,
  onSetSettings,
  onSetViewport,
  onDuplicateSelected,
  onUploadFile,
  isUploading = false,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  drawColor = '#111827',
  drawStrokeWidth = 4,
  onSetDrawColor,
  onSetDrawStrokeWidth,
  onOpenAssetLibrary,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const stickerInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);

  const selectedObject = selectedIds.length === 1 ? objects[selectedIds[0]] : null;

  const handleZoomIn = () => {
    onSetViewport({ scale: Math.min(viewport.scale * 1.2, 5.0) });
  };

  const handleZoomOut = () => {
    onSetViewport({ scale: Math.max(viewport.scale / 1.2, 0.1) });
  };

  const handleZoomReset = () => {
    onSetViewport({ x: 0, y: 0, scale: 1.0 });
  };

  const handleFileInputChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    category: 'image' | 'sticker' | 'background'
  ) => {
    const file = e.target.files?.[0];
    if (file && onUploadFile) {
      onUploadFile(file, category);
    }
    // Reset file input value so re-uploading the same file triggers change
    e.target.value = '';
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 bg-white border-b border-gray-200 shadow-sm z-30">
      {/* Hidden File Inputs for Direct R2 Uploads */}
      <input
        type="file"
        ref={imageInputRef}
        onChange={(e) => handleFileInputChange(e, 'image')}
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
      />
      <input
        type="file"
        ref={stickerInputRef}
        onChange={(e) => handleFileInputChange(e, 'sticker')}
        accept="image/png,image/webp,image/gif"
        className="hidden"
      />
      <input
        type="file"
        ref={bgInputRef}
        onChange={(e) => handleFileInputChange(e, 'background')}
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
      />

      {/* 1. Left Section: Primary Tool Palette */}
      <div className="flex items-center space-x-1">
        <button
          type="button"
          onClick={() => onSelectTool('select')}
          title="Select / Move (V)"
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
            activeTool === 'select'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <span>↖</span>
          <span className="hidden sm:inline">Select</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('pan')}
          title="Pan Hand (H or hold Spacebar)"
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
            activeTool === 'pan'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <span>✋</span>
          <span className="hidden sm:inline">Pan</span>
        </button>

        {(onUndo || onRedo) && (
          <>
            <div className="h-5 w-px bg-gray-200 mx-1" />
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              className="p-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:pointer-events-none"
            >
              ↶
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Shift+Z or Ctrl+Y)"
              className="p-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:pointer-events-none"
            >
              ↷
            </button>
          </>
        )}

        <div className="h-5 w-px bg-gray-200 mx-1" />

        <button
          type="button"
          onClick={() => onSelectTool('rectangle')}
          title="Rectangle (R)"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'rectangle'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          □
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('circle')}
          title="Circle (O)"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'circle'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          ○
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('star')}
          title="Star"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'star'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          ★
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('arrow')}
          title="Arrow (A)"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'arrow'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          ➔
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('line')}
          title="Line (L)"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'line'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          ╱
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('text')}
          title="Text (T)"
          className={`px-2.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
            activeTool === 'text'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          T
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('draw')}
          title="Freehand Draw / Pen (P)"
          className={`px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 ${
            activeTool === 'draw'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <span>✏️</span>
          <span className="hidden lg:inline text-xs">Draw</span>
        </button>

        <div className="h-5 w-px bg-gray-200 mx-1" />

        {/* Phase 11: Media Upload & Library Buttons */}
        {onOpenAssetLibrary && (
          <button
            type="button"
            onClick={onOpenAssetLibrary}
            title="Browse & reuse your uploaded images, stickers, GIFs, and backgrounds"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 flex items-center gap-1.5"
          >
            <span>📁</span>
            <span className="hidden md:inline">My Assets</span>
          </button>
        )}
        <button
          type="button"
          disabled={isUploading}
          onClick={() => imageInputRef.current?.click()}
          title="Upload and insert Image or Animated GIF (JPEG, PNG, WebP, GIF)"
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 border border-gray-200 flex items-center gap-1.5 disabled:opacity-50"
        >
          <span>🖼️</span>
          <span className="hidden md:inline">Upload Image / GIF</span>
        </button>

        <button
          type="button"
          disabled={isUploading}
          onClick={() => stickerInputRef.current?.click()}
          title="Upload Sticker (PNG, WebP, GIF)"
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 border border-gray-200 flex items-center gap-1.5 disabled:opacity-50"
        >
          <span>⭐</span>
          <span className="hidden md:inline">Upload Sticker</span>
        </button>

        {isUploading && (
          <div className="flex items-center gap-1 text-xs text-blue-600 font-medium px-2 py-1 bg-blue-50 rounded-lg animate-pulse">
            <svg
              className="animate-spin h-3.5 w-3.5 text-blue-600"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
            <span>Uploading...</span>
          </div>
        )}
      </div>

      {/* 2. Middle Section: Draw Tool Options or Selected Object Properties */}
      {activeTool === 'draw' && !selectedObject && (
        <div className="flex items-center space-x-2 bg-blue-50 px-3 py-1 rounded-lg border border-blue-200 text-xs">
          <span className="font-semibold text-blue-800">Pen:</span>
          <div className="flex items-center space-x-1">
            {PRESET_COLORS.filter((c) => c !== '#ffffff').map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onSetDrawColor?.(color)}
                className={`w-4 h-4 rounded-full border border-gray-300 ${
                  drawColor === color ? 'ring-2 ring-blue-500 scale-110' : ''
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <div className="h-4 w-px bg-blue-200 mx-1" />
          <select
            value={drawStrokeWidth}
            onChange={(e) => onSetDrawStrokeWidth?.(Number(e.target.value))}
            className="bg-white border border-blue-200 rounded px-1.5 py-0.5 text-xs text-gray-700"
          >
            <option value={2}>Thin (2px)</option>
            <option value={4}>Medium (4px)</option>
            <option value={8}>Thick (8px)</option>
            <option value={14}>Marker (14px)</option>
          </select>
        </div>
      )}

      {selectedObject && (
        <div className="flex items-center space-x-2 bg-gray-50 px-3 py-1 rounded-lg border border-gray-200 text-xs">
          {/* Freehand Stroke Color & Width */}
          {selectedObject.type === 'draw' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-gray-500">Stroke:</span>
                <div className="flex items-center space-x-1">
                  {PRESET_COLORS.filter((c) => c !== '#ffffff').map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() =>
                        onUpdateObject(selectedObject.id, { stroke: color })
                      }
                      className={`w-4 h-4 rounded-full border border-gray-300 ${
                        (selectedObject as DrawCanvasObject).stroke === color
                          ? 'ring-2 ring-blue-500 scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
              <select
                value={(selectedObject as DrawCanvasObject).strokeWidth || 4}
                onChange={(e) =>
                  onUpdateObject(selectedObject.id, {
                    strokeWidth: Number(e.target.value),
                  })
                }
                className="bg-white border border-gray-300 rounded px-1.5 py-0.5 text-xs text-gray-700"
              >
                <option value={2}>2px</option>
                <option value={4}>4px</option>
                <option value={8}>8px</option>
                <option value={14}>14px</option>
              </select>
            </>
          )}

          {/* Fill Color */}
          {selectedObject.type === 'shape' && (
            <div className="flex items-center gap-1.5">
              <span className="text-gray-500">Fill:</span>
              <div className="flex items-center space-x-1">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() =>
                      onUpdateObject(selectedObject.id, { fill: color })
                    }
                    className={`w-4 h-4 rounded-full border border-gray-300 ${
                      (selectedObject as ShapeCanvasObject).fill === color
                        ? 'ring-2 ring-blue-500 scale-110'
                        : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Text Color & Font Size */}
          {selectedObject.type === 'text' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-gray-500">Color:</span>
                <div className="flex items-center space-x-1">
                  {PRESET_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() =>
                        onUpdateObject(selectedObject.id, { fill: color })
                      }
                      className={`w-4 h-4 rounded-full border border-gray-300 ${
                        (selectedObject as TextCanvasObject).fill === color
                          ? 'ring-2 ring-blue-500 scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="h-4 w-px bg-gray-300 mx-1" />

              <div className="flex items-center gap-1">
                <span className="text-gray-500">Size:</span>
                <select
                  value={(selectedObject as TextCanvasObject).fontSize || 20}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      fontSize: Number(e.target.value),
                    })
                  }
                  className="bg-white border border-gray-300 rounded px-1.5 py-0.5 text-xs text-gray-700"
                >
                  <option value={14}>Small (14px)</option>
                  <option value={20}>Medium (20px)</option>
                  <option value={28}>Large (28px)</option>
                  <option value={40}>Extra Large (40px)</option>
                </select>
              </div>
            </>
          )}

          {/* Layer Ordering Controls */}
          <div className="h-4 w-px bg-gray-300 mx-1" />
          <button
            type="button"
            onClick={() => onReorderLayer(selectedObject.id, 'bringToFront')}
            title="Bring to Front"
            className="hover:text-blue-600 px-1 font-bold"
          >
            ⤒
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(selectedObject.id, 'bringForward')}
            title="Bring Forward"
            className="hover:text-blue-600 px-1"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(selectedObject.id, 'sendBackward')}
            title="Send Backward"
            className="hover:text-blue-600 px-1"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(selectedObject.id, 'sendToBack')}
            title="Send to Back"
            className="hover:text-blue-600 px-1 font-bold"
          >
            ⤓
          </button>

          {/* Duplicate & Delete */}
          <div className="h-4 w-px bg-gray-300 mx-1" />
          <button
            type="button"
            onClick={onDuplicateSelected}
            title="Duplicate (Ctrl+D)"
            className="hover:text-blue-600 px-1"
          >
            ⧉
          </button>
          <button
            type="button"
            onClick={() => onRemoveObjects(selectedIds)}
            title="Delete (Backspace / Del)"
            className="text-red-500 hover:text-red-700 px-1 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Multi-selection bar */}
      {selectedIds.length > 1 && (
        <div className="flex items-center space-x-2 bg-blue-50 px-3 py-1 rounded-lg border border-blue-200 text-xs">
          <span className="font-semibold text-blue-800">
            {selectedIds.length} objects selected
          </span>
          <button
            type="button"
            onClick={onDuplicateSelected}
            className="text-blue-700 hover:underline px-1"
          >
            Duplicate All
          </button>
          <button
            type="button"
            onClick={() => onRemoveObjects(selectedIds)}
            className="text-red-600 hover:underline px-1 font-medium"
          >
            Delete All
          </button>
        </div>
      )}

      {/* 3. Right Section: Canvas Background & Zoom Controls */}
      <div className="flex items-center space-x-2 text-xs">
        {/* Background Color Picker */}
        <div className="flex items-center gap-1.5">
          <span className="text-gray-500 hidden md:inline">Canvas:</span>
          <select
            value={settings.backgroundColor}
            onChange={(e) => onSetSettings({ backgroundColor: e.target.value })}
            className="bg-white border border-gray-300 rounded px-2 py-1 text-xs text-gray-700"
          >
            {PRESET_BG_COLORS.map((bg) => (
              <option key={bg.value} value={bg.value}>
                {bg.label}
              </option>
            ))}
          </select>
        </div>

        {/* Custom Background Image Button */}
        <button
          type="button"
          disabled={isUploading}
          onClick={() => bgInputRef.current?.click()}
          title="Upload Custom Background Image"
          className="px-2 py-1 rounded text-xs font-medium border bg-white border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          🖼️ Bg Image
        </button>

        {settings.backgroundImageAssetId && (
          <button
            type="button"
            onClick={() => onSetSettings({ backgroundImageAssetId: undefined })}
            title="Clear Custom Background Image"
            className="px-1.5 py-1 rounded text-xs font-bold text-red-500 hover:bg-red-50 border border-red-200"
          >
            ✕
          </button>
        )}

        {/* Grid Toggle */}
        <button
          type="button"
          onClick={() => onSetSettings({ gridEnabled: !settings.gridEnabled })}
          className={`px-2 py-1 rounded text-xs font-medium border ${
            settings.gridEnabled
              ? 'bg-blue-50 border-blue-300 text-blue-700'
              : 'bg-white border-gray-300 text-gray-600'
          }`}
          title="Toggle Grid Lines"
        >
          Grid
        </button>

        <div className="h-4 w-px bg-gray-200 mx-1" />

        {/* Zoom Controls */}
        <button
          type="button"
          onClick={handleZoomOut}
          className="p-1 hover:bg-gray-100 rounded text-gray-700 font-bold"
          title="Zoom Out"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleZoomReset}
          className="px-1.5 py-0.5 hover:bg-gray-100 rounded text-gray-700 font-mono"
          title="Reset Zoom to 100%"
        >
          {Math.round(viewport.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={handleZoomIn}
          className="p-1 hover:bg-gray-100 rounded text-gray-700 font-bold"
          title="Zoom In"
        >
          +
        </button>
      </div>
    </div>
  );
};
