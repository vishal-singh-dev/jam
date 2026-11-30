import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Stage, Layer, Rect as KonvaRect, Line as KonvaLine, Transformer } from 'react-konva';
import Konva from 'konva';
import { v4 as uuidv4 } from 'uuid';
import {
  CanvasObject,
  CanvasSettings,
  CanvasTool,
  Point,
  Rect,
  TextCanvasObject,
  ShapeCanvasObject,
  StickerCanvasObject,
  ImageCanvasObject,
  ViewportState,
} from '../types';
import {
  screenToCanvas,
  calculateZoomAtPoint,
  normalizeRect,
  rectsIntersect,
} from '../coordinates';
import { TextNode } from './TextNode';
import { ShapeNode } from './ShapeNode';
import { MediaNode } from './MediaNode';

export interface CanvasRendererProps {
  objects: Record<string, CanvasObject>;
  layers: string[];
  settings: CanvasSettings;
  viewport: ViewportState;
  selectedIds: string[];
  activeTool: CanvasTool;
  onUpdateObject: (id: string, patch: Partial<CanvasObject>) => void;
  onAddObject: (obj: CanvasObject) => void;
  onSelectObjects: (ids: string[]) => void;
  onToggleSelectObject: (id: string) => void;
  onClearSelection: () => void;
  onSetViewport: (patch: Partial<ViewportState>) => void;
  onSetActiveTool: (tool: CanvasTool) => void;
}

export const CanvasRenderer: React.FC<CanvasRendererProps> = ({
  objects,
  layers,
  settings,
  viewport,
  selectedIds,
  activeTool,
  onUpdateObject,
  onAddObject,
  onSelectObjects,
  onToggleSelectObject,
  onClearSelection,
  onSetViewport,
  onSetActiveTool,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);

  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  // Marquee selection state
  const [isMarqueeSelecting, setIsMarqueeSelecting] = useState(false);
  const [marqueeStart, setMarqueeStart] = useState<Point | null>(null);
  const [marqueeCurrent, setMarqueeCurrent] = useState<Point | null>(null);

  // Resize listener for responsive canvas
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.offsetWidth || 800,
          height: containerRef.current.offsetHeight || 600,
        });
      }
    };

    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Keyboard shortcut listener (Spacebar for temporary pan)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isSpacePressed && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
        setIsSpacePressed(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isSpacePressed]);

  // Update Konva Transformer nodes whenever selection changes
  useEffect(() => {
    if (!transformerRef.current || !stageRef.current) return;
    const stage = stageRef.current;

    const selectedNodes: Konva.Node[] = [];
    for (const id of selectedIds) {
      const node = stage.findOne(`#${id}`);
      if (node) {
        selectedNodes.push(node);
      }
    }

    transformerRef.current.nodes(selectedNodes);
    transformerRef.current.getLayer()?.batchDraw();
  }, [selectedIds, objects, layers]);

  // Wheel zoom handler
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    // Determine zoom factor: negative deltaY means zoom in
    const zoomFactor = e.evt.deltaY < 0 ? 1.08 : 0.92;
    const newViewport = calculateZoomAtPoint(viewport, pointer, zoomFactor);
    onSetViewport(newViewport);
  };

  // Stage pointer down handler (for pan, click-to-create, or marquee selection)
  const handleStagePointerDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = stageRef.current;
    if (!stage) return;

    const clickedOnStage = e.target === stage || e.target.hasName('canvas-bg');
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    // 1. Pan mode or Space key or Middle click: Stage handles dragging
    if (activeTool === 'pan' || isSpacePressed || (e.evt as MouseEvent).button === 1) {
      return;
    }

    // 2. Click to create new object
    if (activeTool !== 'select') {
      const worldPos = screenToCanvas(pointer, viewport);

      if (activeTool === 'text') {
        const newText: TextCanvasObject = {
          id: uuidv4(),
          type: 'text',
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          width: 200,
          height: 40,
          rotation: 0,
          content: 'New Text',
          fontSize: 22,
          fontFamily: 'Inter',
          fill: '#111827',
        };
        onAddObject(newText);
      } else if (
        activeTool === 'rectangle' ||
        activeTool === 'circle' ||
        activeTool === 'star' ||
        activeTool === 'arrow' ||
        activeTool === 'line'
      ) {
        const newShape: ShapeCanvasObject = {
          id: uuidv4(),
          type: 'shape',
          shapeType: activeTool,
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          width: 140,
          height: 100,
          rotation: 0,
          fill: activeTool === 'arrow' || activeTool === 'line' ? '#2563eb' : '#3b82f6',
          stroke: '#1d4ed8',
          strokeWidth: 2,
        };
        onAddObject(newShape);
      } else if (activeTool === 'sticker') {
        const newSticker: StickerCanvasObject = {
          id: uuidv4(),
          type: 'sticker',
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          width: 100,
          height: 100,
          rotation: 0,
          assetId: 'sticker-placeholder',
          mediaType: 'sticker',
        };
        onAddObject(newSticker);
      } else if (activeTool === 'image') {
        const newImage: ImageCanvasObject = {
          id: uuidv4(),
          type: 'image',
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          width: 160,
          height: 120,
          rotation: 0,
          assetId: 'image-placeholder',
          mediaType: 'image',
        };
        onAddObject(newImage);
      }

      onSetActiveTool('select');
      return;
    }

    // 3. Selection mode on empty background: start marquee selection
    if (clickedOnStage && activeTool === 'select') {
      const isShift = (e.evt as MouseEvent).shiftKey;
      if (!isShift) {
        onClearSelection();
      }
      setIsMarqueeSelecting(true);
      setMarqueeStart(pointer);
      setMarqueeCurrent(pointer);
    }
  };

  const handleStagePointerMove = (_e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!isMarqueeSelecting) return;
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (pointer) {
      setMarqueeCurrent(pointer);
    }
  };

  const handleStagePointerUp = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (isMarqueeSelecting && marqueeStart && marqueeCurrent) {
      setIsMarqueeSelecting(false);

      // Compute marquee rect in screen coords, then convert to world coords
      const screenRect = normalizeRect(marqueeStart, marqueeCurrent);

      // Only perform multi-select if dragged beyond tiny click threshold
      if (screenRect.width > 5 || screenRect.height > 5) {
        const topLeft = screenToCanvas({ x: screenRect.x, y: screenRect.y }, viewport);
        const bottomRight = screenToCanvas(
          { x: screenRect.x + screenRect.width, y: screenRect.y + screenRect.height },
          viewport
        );
        const worldRect: Rect = {
          x: topLeft.x,
          y: topLeft.y,
          width: bottomRight.x - topLeft.x,
          height: bottomRight.y - topLeft.y,
        };

        const matchingIds: string[] = [];
        for (const [id, obj] of Object.entries(objects)) {
          const objRect: Rect = {
            x: obj.x,
            y: obj.y,
            width: obj.width,
            height: obj.height,
          };
          if (rectsIntersect(worldRect, objRect)) {
            matchingIds.push(id);
          }
        }

        const isShift = (e.evt as MouseEvent).shiftKey;
        if (isShift) {
          const union = Array.from(new Set([...selectedIds, ...matchingIds]));
          onSelectObjects(union);
        } else {
          onSelectObjects(matchingIds);
        }
      }

      setMarqueeStart(null);
      setMarqueeCurrent(null);
    }
  };

  const handleStageDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    // When the whole stage is dragged for panning
    if (e.target === stageRef.current) {
      onSetViewport({
        x: Math.round(e.target.x()),
        y: Math.round(e.target.y()),
      });
    }
  };

  const handleObjectSelect = useCallback(
    (id: string, isShift: boolean) => {
      if (isShift) {
        onToggleSelectObject(id);
      } else {
        onSelectObjects([id]);
      }
    },
    [onToggleSelectObject, onSelectObjects]
  );

  // Render grid lines across visible area
  const renderGridLines = () => {
    if (!settings.gridEnabled) return null;

    const gridSize = (settings.gridSize || 25) * viewport.scale;
    if (gridSize < 8) return null; // Too dense to render legibly

    const lines = [];
    const offsetX = viewport.x % gridSize;
    const offsetY = viewport.y % gridSize;

    // Vertical lines
    for (let x = offsetX; x < dimensions.width; x += gridSize) {
      lines.push(
        <KonvaLine
          key={`v-${x}`}
          points={[x, 0, x, dimensions.height]}
          stroke="#f1f5f9"
          strokeWidth={1}
          listening={false}
        />
      );
    }

    // Horizontal lines
    for (let y = offsetY; y < dimensions.height; y += gridSize) {
      lines.push(
        <KonvaLine
          key={`h-${y}`}
          points={[0, y, dimensions.width, y]}
          stroke="#f1f5f9"
          strokeWidth={1}
          listening={false}
        />
      );
    }

    return lines;
  };

  const marqueeRect =
    isMarqueeSelecting && marqueeStart && marqueeCurrent
      ? normalizeRect(marqueeStart, marqueeCurrent)
      : null;

  const isStageDraggable = activeTool === 'pan' || isSpacePressed;

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none ${
        activeTool === 'pan' || isSpacePressed
          ? 'cursor-grab active:cursor-grabbing'
          : activeTool !== 'select'
          ? 'cursor-crosshair'
          : 'cursor-default'
      }`}
    >
      <Stage
        ref={stageRef}
        width={dimensions.width}
        height={dimensions.height}
        x={viewport.x}
        y={viewport.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        draggable={isStageDraggable}
        onWheel={handleWheel}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onDragEnd={handleStageDragEnd}
      >
        {/* Layer 1: Background & Grid */}
        <Layer listening={false}>
          {/* Static background color */}
          <KonvaRect
            x={-viewport.x / viewport.scale}
            y={-viewport.y / viewport.scale}
            width={dimensions.width / viewport.scale}
            height={dimensions.height / viewport.scale}
            fill={settings.backgroundColor || '#ffffff'}
          />
        </Layer>

        {/* Screen-space Grid Layer */}
        <Layer listening={false}>
          {renderGridLines()}
        </Layer>

        {/* Layer 2: Canvas Objects */}
        <Layer>
          {/* Hit-testable background rectangle to capture empty canvas clicks */}
          <KonvaRect
            name="canvas-bg"
            x={-viewport.x / viewport.scale - 5000}
            y={-viewport.y / viewport.scale - 5000}
            width={dimensions.width / viewport.scale + 10000}
            height={dimensions.height / viewport.scale + 10000}
            fill="transparent"
          />

          {/* Render objects strictly ordered by layers array (z-index) */}
          {layers.map((id) => {
            const obj = objects[id];
            if (!obj) return null;
            const isSelected = selectedIds.includes(id);

            switch (obj.type) {
              case 'text':
                return (
                  <TextNode
                    key={obj.id}
                    object={obj as TextCanvasObject}
                    isSelected={isSelected}
                    onSelect={handleObjectSelect}
                    onChange={onUpdateObject}
                  />
                );
              case 'shape':
                return (
                  <ShapeNode
                    key={obj.id}
                    object={obj as ShapeCanvasObject}
                    isSelected={isSelected}
                    onSelect={handleObjectSelect}
                    onChange={onUpdateObject}
                  />
                );
              case 'sticker':
              case 'image':
                return (
                  <MediaNode
                    key={obj.id}
                    object={obj as StickerCanvasObject | ImageCanvasObject}
                    isSelected={isSelected}
                    onSelect={handleObjectSelect}
                    onChange={onUpdateObject}
                  />
                );
              default:
                return null;
            }
          })}

          {/* Selection Transformer */}
          <Transformer
            ref={transformerRef}
            boundBoxFunc={(oldBox, newBox) => {
              // Clamp min dimensions
              if (Math.abs(newBox.width) < 15 || Math.abs(newBox.height) < 15) {
                return oldBox;
              }
              return newBox;
            }}
            rotateEnabled={true}
            enabledAnchors={[
              'top-left',
              'top-center',
              'top-right',
              'middle-right',
              'bottom-right',
              'bottom-center',
              'bottom-left',
              'middle-left',
            ]}
            anchorSize={8}
            anchorCornerRadius={2}
            borderStroke="#3b82f6"
            anchorStroke="#3b82f6"
            anchorFill="#ffffff"
            anchorStrokeWidth={1.5}
            padding={2}
          />
        </Layer>
      </Stage>

      {/* Screen-space Marquee Box Overlay (DOM for crisp anti-aliasing) */}
      {marqueeRect && (
        <div
          className="absolute pointer-events-none border border-blue-500 bg-blue-500/15 rounded-sm z-20"
          style={{
            left: marqueeRect.x,
            top: marqueeRect.y,
            width: marqueeRect.width,
            height: marqueeRect.height,
          }}
        />
      )}
    </div>
  );
};
