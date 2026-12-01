import React, { useRef } from 'react';
import { Group, Line as KonvaLine } from 'react-konva';
import Konva from 'konva';
import { DrawCanvasObject } from '../types';

export interface DrawNodeProps {
  object: DrawCanvasObject;
  isSelected: boolean;
  onSelect: (id: string, isShift: boolean) => void;
  onChange: (id: string, patch: Partial<DrawCanvasObject>) => void;
}

export const DrawNode: React.FC<DrawNodeProps> = ({
  object,
  onSelect,
  onChange,
}) => {
  const groupRef = useRef<Konva.Group>(null);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    e.cancelBubble = true;
    onSelect(object.id, e.evt.shiftKey);
  };

  const handleTouchStart = (e: Konva.KonvaEventObject<TouchEvent>) => {
    e.cancelBubble = true;
    onSelect(object.id, Boolean((e.evt as unknown as MouseEvent).shiftKey));
  };

  const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    onChange(object.id, {
      x: Math.round(e.target.x()),
      y: Math.round(e.target.y()),
    });
  };

  const handleTransformEnd = () => {
    const node = groupRef.current;
    if (!node) return;
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();

    node.scaleX(1);
    node.scaleY(1);

    const scaledPoints = object.points.map((coord, idx) =>
      idx % 2 === 0 ? Math.round(coord * scaleX * 10) / 10 : Math.round(coord * scaleY * 10) / 10
    );

    onChange(object.id, {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      width: Math.max(8, Math.round(object.width * scaleX)),
      height: Math.max(8, Math.round(object.height * scaleY)),
      points: scaledPoints,
      rotation: Math.round(node.rotation()),
    });
  };

  return (
    <Group
      ref={groupRef}
      id={object.id}
      name="canvas-object"
      x={object.x}
      y={object.y}
      width={Math.max(8, object.width)}
      height={Math.max(8, object.height)}
      rotation={object.rotation || 0}
      opacity={object.opacity ?? 1}
      draggable
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onDragEnd={handleDragEnd}
      onTransformEnd={handleTransformEnd}
    >
      <KonvaLine
        points={object.points}
        stroke={object.stroke || '#111827'}
        strokeWidth={object.strokeWidth || 4}
        tension={object.tension ?? 0.4}
        lineCap="round"
        lineJoin="round"
        hitStrokeWidth={16}
      />
    </Group>
  );
};
