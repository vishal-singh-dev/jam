import React, { useRef } from 'react';
import { Group, Rect, Text } from 'react-konva';
import Konva from 'konva';
import { StickerCanvasObject, ImageCanvasObject } from '../types';

export interface MediaNodeProps {
  object: StickerCanvasObject | ImageCanvasObject;
  isSelected: boolean;
  onSelect: (id: string, isShift: boolean) => void;
  onChange: (id: string, patch: Partial<StickerCanvasObject | ImageCanvasObject>) => void;
}

export const MediaNode: React.FC<MediaNodeProps> = ({
  object,
  onSelect,
  onChange,
}) => {
  const groupRef = useRef<Konva.Group>(null);

  const handleClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    onSelect(object.id, e.evt.shiftKey);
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
      width: Math.max(20, Math.round(object.width * scaleX)),
      height: Math.max(20, Math.round(object.height * scaleY)),
      rotation: Math.round(node.rotation()),
    });
  };

  const isSticker = object.type === 'sticker';
  const label = isSticker ? '⭐ Sticker' : '🖼️ Image';
  const bgFill = isSticker ? '#fef3c7' : '#e0e7ff';
  const strokeColor = isSticker ? '#f59e0b' : '#6366f1';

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
      opacity={object.opacity ?? 1}
      draggable
      onClick={handleClick}
      onTap={(e) => onSelect(object.id, Boolean((e.evt as unknown as MouseEvent).shiftKey))}
      onDragEnd={handleDragEnd}
      onTransformEnd={handleTransformEnd}
    >
      <Rect
        x={0}
        y={0}
        width={object.width}
        height={object.height}
        fill={bgFill}
        stroke={strokeColor}
        strokeWidth={2}
        cornerRadius={8}
      />
      <Text
        x={8}
        y={object.height / 2 - 10}
        width={object.width - 16}
        text={label}
        align="center"
        fontSize={14}
        fontFamily="Inter, sans-serif"
        fill={strokeColor}
      />
    </Group>
  );
};
