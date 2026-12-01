import React, { useRef, useEffect } from 'react';
import { Text as KonvaText } from 'react-konva';
import Konva from 'konva';
import { TextCanvasObject } from '../types';

export interface TextNodeProps {
  object: TextCanvasObject;
  isSelected: boolean;
  onSelect: (id: string, isShift: boolean) => void;
  onChange: (id: string, patch: Partial<TextCanvasObject>) => void;
}

export const TextNode: React.FC<TextNodeProps> = ({
  object,
  isSelected,
  onSelect,
  onChange,
}) => {
  const shapeRef = useRef<Konva.Text>(null);

  useEffect(() => {
    if (isSelected && shapeRef.current) {
      shapeRef.current.getLayer()?.batchDraw();
    }
  }, [isSelected]);

  const handleDoubleClick = () => {
    const newContent = window.prompt('Edit text content:', object.content);
    if (newContent !== null) {
      onChange(object.id, { content: newContent });
    }
  };

  return (
    <KonvaText
      ref={shapeRef}
      id={object.id}
      name="canvas-object"
      x={object.x}
      y={object.y}
      text={object.content}
      fontSize={object.fontSize || 20}
      fontFamily={object.fontFamily || 'Inter, sans-serif'}
      fill={object.fill || '#111827'}
      align={object.textAlign || 'left'}
      width={object.width}
      rotation={object.rotation || 0}
      opacity={object.opacity ?? 1}
      padding={4}
      draggable
      onMouseDown={(e) => {
        e.cancelBubble = true;
        onSelect(object.id, e.evt.shiftKey);
      }}
      onTouchStart={(e) => {
        e.cancelBubble = true;
        onSelect(object.id, Boolean((e.evt as unknown as MouseEvent).shiftKey));
      }}
      onDblClick={handleDoubleClick}
      onDblTap={handleDoubleClick}
      onDragEnd={(e) => {
          onChange(object.id, {
            x: Math.round(e.target.x()),
            y: Math.round(e.target.y()),
          });
        }}
        onTransformEnd={() => {
          const node = shapeRef.current;
          if (!node) return;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();

          // Reset scale and adjust width/fontSize
          node.scaleX(1);
          node.scaleY(1);

          onChange(object.id, {
            x: Math.round(node.x()),
            y: Math.round(node.y()),
            width: Math.max(20, Math.round(node.width() * scaleX)),
            fontSize: Math.max(8, Math.round((object.fontSize || 20) * scaleY)),
            rotation: Math.round(node.rotation()),
          });
        }}
      />
  );
};
