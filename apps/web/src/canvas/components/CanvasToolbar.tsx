import React from 'react';
import {
  CanvasObject,
  CanvasSettings,
  CanvasTool,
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
}) => {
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

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 bg-white border-b border-gray-200 shadow-sm z-30">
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
          onClick={() => onSelectTool('sticker')}
          title="Add Sticker"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'sticker'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          ⭐
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('image')}
          title="Add Image"
          className={`p-2 rounded-lg text-sm transition-colors ${
            activeTool === 'image'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          🖼️
        </button>
      </div>

      {/* 2. Middle Section: Selected Object Properties */}
      {selectedObject && (
        <div className="flex items-center space-x-2 bg-gray-50 px-3 py-1 rounded-lg border border-gray-200 text-xs">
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

              <div className="flex items-center gap-1 ml-2">
                <span className="text-gray-500">Size:</span>
                <select
                  value={(selectedObject as TextCanvasObject).fontSize || 20}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      fontSize: parseInt(e.target.value, 10),
                    })
                  }
                  className="bg-white border border-gray-300 rounded px-1.5 py-0.5 text-xs"
                >
                  <option value={14}>14</option>
                  <option value={18}>18</option>
                  <option value={22}>22</option>
                  <option value={28}>28</option>
                  <option value={36}>36</option>
                  <option value={48}>48</option>
                </select>
              </div>
            </>
          )}

          {/* Layer Ordering Buttons */}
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
