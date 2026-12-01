import React, { useRef } from 'react';
import {
  Rect as KonvaRect,
  Circle as KonvaCircle,
  Star as KonvaStar,
  Arrow as KonvaArrow,
  Line as KonvaLine,
  Group,
} from 'react-konva';
import Konva from 'konva';
import { ShapeCanvasObject } from '../types';

export interface ShapeNodeProps {
  object: ShapeCanvasObject;
  isSelected: boolean;
  onSelect: (id: string, isShift: boolean) => void;
  onChange: (id: string, patch: Partial<ShapeCanvasObject>) => void;
}

export const ShapeNode: React.FC<ShapeNodeProps> = ({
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

    onChange(object.id, {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      width: Math.max(10, Math.round(object.width * scaleX)),
      height: Math.max(10, Math.round(object.height * scaleY)),
      rotation: Math.round(node.rotation()),
    });
  };

  const commonProps = {
    fill: object.fill,
    stroke: object.stroke,
    strokeWidth: object.strokeWidth || 2,
    opacity: object.opacity ?? 1,
  };

  const renderShapeElement = () => {
    switch (object.shapeType) {
      case 'circle': {
        const radius = Math.min(object.width, object.height) / 2;
        return (
          <KonvaCircle
            x={object.width / 2}
            y={object.height / 2}
            radius={radius}
            {...commonProps}
          />
        );
      }
      case 'star': {
        const radius = Math.min(object.width, object.height) / 2;
        return (
          <KonvaStar
            x={object.width / 2}
            y={object.height / 2}
            numPoints={5}
            innerRadius={radius * 0.45}
            outerRadius={radius}
            {...commonProps}
          />
        );
      }
      case 'arrow': {
        return (
          <KonvaArrow
            points={[0, object.height / 2, object.width, object.height / 2]}
            pointerLength={12}
            pointerWidth={10}
            fill={object.stroke || object.fill}
            stroke={object.stroke || object.fill}
            strokeWidth={object.strokeWidth || 3}
            hitStrokeWidth={16}
            opacity={object.opacity ?? 1}
          />
        );
      }
      case 'line': {
        return (
          <KonvaLine
            points={[0, 0, object.width, object.height]}
            stroke={object.stroke || object.fill}
            strokeWidth={object.strokeWidth || 3}
            hitStrokeWidth={16}
            opacity={object.opacity ?? 1}
          />
        );
      }
      case 'rectangle':
      default: {
        return (
          <KonvaRect
            x={0}
            y={0}
            width={object.width}
            height={object.height}
            cornerRadius={4}
            {...commonProps}
          />
        );
      }
    }
  };

  return (
    <Group
      ref={groupRef}
      id={object.id}
      name="canvas-object"
      x={object.x}
      y={object.y}
      width={object.width}
      height={object.height}
      rotation={object.rotation || 0}
      draggable
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onDragEnd={handleDragEnd}
      onTransformEnd={handleTransformEnd}
    >
      {renderShapeElement()}
    </Group>
  );
};
