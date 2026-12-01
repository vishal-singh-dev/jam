import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Stage,
  Layer,
  Rect as KonvaRect,
  Line as KonvaLine,
  Image as KonvaImage,
  Transformer,
} from 'react-konva';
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
  DrawCanvasObject,
  ViewportState,
} from '../types';
import {
  screenToCanvas,
  calculateZoomAtPoint,
  normalizeRect,
  rectsIntersect,
} from '../coordinates';
import { resolveAssetUrl } from '../assetResolver';
import { TextNode } from './TextNode';
import { ShapeNode } from './ShapeNode';
import { MediaNode } from './MediaNode';
import { DrawNode } from './DrawNode';

export interface CanvasRendererProps {
  objects: Record<string, CanvasObject>;
  layers: string[];
  settings: CanvasSettings;
  viewport: ViewportState;
  selectedIds: string[];
  activeTool: CanvasTool;
  drawColor?: string;
  drawStrokeWidth?: number;
  onUpdateObject: (id: string, patch: Partial<CanvasObject>) => void;
  onAddObject: (obj: CanvasObject, autoSelect?: boolean) => void;
  onSelectObjects: (ids: string[]) => void;
  onToggleSelectObject: (id: string) => void;
  onClearSelection: () => void;
  onSetViewport: (patch: Partial<ViewportState>) => void;
  onSetActiveTool: (tool: CanvasTool) => void;
  onDropFiles?: (files: FileList | File[], worldPos: Point) => void;
}

export const CanvasRenderer: React.FC<CanvasRendererProps> = ({
  objects,
  layers,
  settings,
  viewport,
  selectedIds,
  activeTool,
  drawColor = '#111827',
  drawStrokeWidth = 4,
  onUpdateObject,
  onAddObject,
  onSelectObjects,
  onToggleSelectObject,
  onClearSelection,
  onSetViewport,
  onSetActiveTool,
  onDropFiles,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);

  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Background Image State
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);

  // Marquee selection state
  const [isMarqueeSelecting, setIsMarqueeSelecting] = useState(false);
  const [marqueeStart, setMarqueeStart] = useState<Point | null>(null);
  const [marqueeCurrent, setMarqueeCurrent] = useState<Point | null>(null);

  // Freehand drawing stroke state (world coordinates)
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<number[]>([]);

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

  // Load custom background image if asset ID is configured
  useEffect(() => {
    if (!settings.backgroundImageAssetId) {
      setBackgroundImage(null);
      return;
    }

    let isMounted = true;
    resolveAssetUrl(settings.backgroundImageAssetId).then((url) => {
      if (!isMounted || !url) return;
      if (typeof window !== 'undefined' && typeof window.Image !== 'undefined') {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (isMounted) setBackgroundImage(img);
        };
        img.src = url;
      }
    });

    return () => {
      isMounted = false;
    };
  }, [settings.backgroundImageAssetId]);

  // Keyboard shortcut listener (Spacebar for temporary pan)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !isSpacePressed &&
        (e.target as HTMLElement).tagName !== 'INPUT' &&
        (e.target as HTMLElement).tagName !== 'TEXTAREA'
      ) {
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
  }, [selectedIds, objects]);

  // Focal-point cursor zoom with mouse wheel
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    // Delta normalization
    const zoomFactor = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const nextViewport = calculateZoomAtPoint(
      viewport,
      { x: pointer.x, y: pointer.y },
      zoomFactor
    );
    onSetViewport(nextViewport);
  };

  // Stage Drag Handlers (Viewport Pan)
  const isPanningActive = activeTool === 'pan' || isSpacePressed;

  const handleStageDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    if (e.target === stageRef.current) {
      onSetViewport({
        x: Math.round(e.target.x()),
        y: Math.round(e.target.y()),
      });
    }
  };

  // Stage pointer click: Object Creation & Deselect
  const handleStagePointerDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = stageRef.current;
    if (!stage) return;

    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const clickedOnStage =
      e.target === stage || e.target.name() === 'canvas-bg' || e.target.name() === 'background-layer';

    // 1. If currently panning, don't create or marquee select
    if (isPanningActive) return;

    // 1b. Freehand drawing mode: start a new stroke anywhere on the canvas
    if (activeTool === 'draw') {
      const worldPos = screenToCanvas({ x: pointer.x, y: pointer.y }, viewport);
      setIsDrawing(true);
      setDrawingPoints([worldPos.x, worldPos.y, worldPos.x, worldPos.y]);
      return;
    }

    // 2. Object Creation via Click
    if (clickedOnStage && activeTool !== 'select') {
      const worldPos = screenToCanvas({ x: pointer.x, y: pointer.y }, viewport);

      if (activeTool === 'text') {
        const newText: TextCanvasObject = {
          id: uuidv4(),
          type: 'text',
          content: 'Click or double click to edit',
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          width: 220,
          height: 48,
          rotation: 0,
          fontFamily: 'Inter, sans-serif',
          fontSize: 20,
          fill: '#111827',
          textAlign: 'left',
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
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    if (isDrawing) {
      const worldPos = screenToCanvas({ x: pointer.x, y: pointer.y }, viewport);
      setDrawingPoints((prev) => {
        if (prev.length >= 2) {
          const lastX = prev[prev.length - 2];
          const lastY = prev[prev.length - 1];
          const dx = worldPos.x - lastX;
          const dy = worldPos.y - lastY;
          if (dx * dx + dy * dy < 4) return prev;
        }
        return [...prev, worldPos.x, worldPos.y];
      });
      return;
    }

    if (!isMarqueeSelecting) return;
    setMarqueeCurrent(pointer);
  };

  const handleStagePointerUp = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (isDrawing) {
      setIsDrawing(false);
      if (drawingPoints.length >= 2) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (let i = 0; i < drawingPoints.length; i += 2) {
          const px = drawingPoints[i];
          const py = drawingPoints[i + 1];
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }

        const relativePoints = drawingPoints.map((coord, idx) =>
          idx % 2 === 0 ? Math.round((coord - minX) * 10) / 10 : Math.round((coord - minY) * 10) / 10
        );

        const newDraw: DrawCanvasObject = {
          id: uuidv4(),
          type: 'draw',
          x: Math.round(minX),
          y: Math.round(minY),
          width: Math.max(8, Math.round(maxX - minX)),
          height: Math.max(8, Math.round(maxY - minY)),
          rotation: 0,
          points: relativePoints,
          stroke: drawColor,
          strokeWidth: drawStrokeWidth,
          tension: 0.4,
        };
        onAddObject(newDraw, false);
      }
      setDrawingPoints([]);
      return;
    }

    if (isMarqueeSelecting && marqueeStart && marqueeCurrent) {
      setIsMarqueeSelecting(false);

      const screenMarquee = normalizeRect(marqueeStart, marqueeCurrent);

      // Only perform multi-select if the user dragged more than 5px
      if (screenMarquee.width > 5 || screenMarquee.height > 5) {
        const topLeftCanvas = screenToCanvas(
          { x: screenMarquee.x, y: screenMarquee.y },
          viewport
        );
        const bottomRightCanvas = screenToCanvas(
          {
            x: screenMarquee.x + screenMarquee.width,
            y: screenMarquee.y + screenMarquee.height,
          },
          viewport
        );
        const canvasMarqueeRect: Rect = {
          x: topLeftCanvas.x,
          y: topLeftCanvas.y,
          width: bottomRightCanvas.x - topLeftCanvas.x,
          height: bottomRightCanvas.y - topLeftCanvas.y,
        };

        const matchingIds: string[] = [];
        for (const [id, obj] of Object.entries(objects)) {
          const objRect: Rect = {
            x: obj.x,
            y: obj.y,
            width: obj.width,
            height: obj.height,
          };
          if (rectsIntersect(canvasMarqueeRect, objRect)) {
            matchingIds.push(id);
          }
        }

        const isShift = (e.evt as MouseEvent).shiftKey;
        if (isShift) {
          const combined = Array.from(new Set([...selectedIds, ...matchingIds]));
          onSelectObjects(combined);
        } else {
          onSelectObjects(matchingIds);
        }
      }

      setMarqueeStart(null);
      setMarqueeCurrent(null);
    }
  };

  // Node selection handlers
  const handleObjectSelect = useCallback(
    (id: string, isShift: boolean) => {
      if (activeTool !== 'select') return;
      if (isShift) {
        onToggleSelectObject(id);
      } else {
        if (selectedIds.length !== 1 || selectedIds[0] !== id) {
          onSelectObjects([id]);
        }
      }
    },
    [activeTool, selectedIds, onToggleSelectObject, onSelectObjects]
  );

  // Compute grid lines in screen space
  const renderGridLines = () => {
    if (!settings.gridEnabled) return null;

    const gridSize = settings.gridSize * viewport.scale;
    if (gridSize < 12) return null;

    const offsetX = (viewport.x % gridSize + gridSize) % gridSize;
    const offsetY = (viewport.y % gridSize + gridSize) % gridSize;

    const lines: React.ReactNode[] = [];
    const color = '#e5e7eb';

    // Vertical lines
    for (let x = offsetX; x < dimensions.width; x += gridSize) {
      lines.push(
        <KonvaLine
          key={`v-${x}`}
          points={[x, 0, x, dimensions.height]}
          stroke={color}
          strokeWidth={1}
          opacity={0.65}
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
          stroke={color}
          strokeWidth={1}
          opacity={0.65}
          listening={false}
        />
      );
    }

    return lines;
  };

  // Screen-space marquee overlay
  const marqueeRect =
    isMarqueeSelecting && marqueeStart && marqueeCurrent
      ? normalizeRect(marqueeStart, marqueeCurrent)
      : null;

  // Drag and Drop files onto Canvas
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFiles) {
      const rect = containerRef.current?.getBoundingClientRect();
      const dropX = rect ? e.clientX - rect.left : e.clientX;
      const dropY = rect ? e.clientY - rect.top : e.clientY;
      const worldPos = screenToCanvas({ x: dropX, y: dropY }, viewport);
      onDropFiles(e.dataTransfer.files, worldPos);
    }
  };

  return (
    <div
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative w-full h-full overflow-hidden select-none ${
        isPanningActive
          ? 'cursor-grab active:cursor-grabbing'
          : activeTool === 'select'
          ? 'cursor-default'
          : 'cursor-crosshair'
      }`}
      style={{ backgroundColor: settings.backgroundColor || '#ffffff' }}
    >
      <Stage
        ref={stageRef}
        width={dimensions.width}
        height={dimensions.height}
        x={viewport.x}
        y={viewport.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        draggable={isPanningActive}
        onWheel={handleWheel}
        onDragEnd={handleStageDragEnd}
        onMouseDown={handleStagePointerDown}
        onMouseMove={handleStagePointerMove}
        onMouseUp={handleStagePointerUp}
        onTouchStart={handleStagePointerDown}
        onTouchMove={handleStagePointerMove}
        onTouchEnd={handleStagePointerUp}
      >
        {/* Layer 1: Optional Custom Background Image */}
        {backgroundImage && (
          <Layer listening={false}>
            <KonvaImage
              image={backgroundImage}
              x={0}
              y={0}
              width={settings.width || 1920}
              height={settings.height || 1080}
              opacity={0.85}
            />
          </Layer>
        )}

        {/* Screen-space Grid Layer */}
        <Layer listening={false}>{renderGridLines()}</Layer>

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
              case 'draw':
                return (
                  <DrawNode
                    key={obj.id}
                    object={obj as DrawCanvasObject}
                    isSelected={isSelected}
                    onSelect={handleObjectSelect}
                    onChange={onUpdateObject}
                  />
                );
              default:
                return null;
            }
          })}

          {/* In-progress Freehand Stroke Preview */}
          {isDrawing && drawingPoints.length >= 2 && (
            <KonvaLine
              points={drawingPoints}
              stroke={drawColor}
              strokeWidth={drawStrokeWidth}
              tension={0.4}
              lineCap="round"
              lineJoin="round"
              listening={false}
            />
          )}

          {/* Selection Transformer */}
          <Transformer
            ref={transformerRef}
            boundBoxFunc={(oldBox, newBox) => {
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

      {/* Drag & Drop Visual Target Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 bg-blue-500/10 border-4 border-dashed border-blue-500/60 rounded-xl flex items-center justify-center pointer-events-none z-30 m-2">
          <div className="bg-white/95 backdrop-blur-md px-6 py-4 rounded-2xl shadow-xl border border-blue-200 text-blue-700 font-semibold text-sm flex items-center gap-3">
            <span className="text-2xl">📥</span>
            <span>Drop image, sticker, or animated GIF to place on canvas</span>
          </div>
        </div>
      )}
    </div>
  );
};
