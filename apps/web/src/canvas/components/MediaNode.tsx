import React, { useRef, useState, useEffect } from 'react';
import { Group, Rect, Text, Image as KonvaImage } from 'react-konva';
import Konva from 'konva';
import { StickerCanvasObject, ImageCanvasObject } from '../types';
import { resolveAssetUrl } from '../assetResolver';
import { decodeGif, GifPlayer } from '../gifDecoder';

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

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [staticImage, setStaticImage] = useState<CanvasImageSource | null>(null);
  const [animatedFrame, setAnimatedFrame] = useState<CanvasImageSource | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);

  const isSticker = object.type === 'sticker';
  const isGif = object.isAnimated || object.mediaType === 'gif';

  // 1. Resolve authorized asset download URL
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setHasError(false);

    resolveAssetUrl(object.assetId)
      .then((url) => {
        if (!isMounted) return;
        if (url) {
          setImageUrl(url);
        } else {
          setHasError(true);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn(`Failed to resolve asset URL for ${object.assetId}:`, err);
        setHasError(true);
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [object.assetId]);

  // 2. Load and render media based on whether it is an animated GIF or static image
  useEffect(() => {
    if (!imageUrl) return;

    let isMounted = true;
    let gifPlayer: GifPlayer | null = null;

    if (isGif) {
      // Animated GIF playback pipeline
      (async () => {
        try {
          setIsLoading(true);
          const response = await fetch(imageUrl);
          if (!response.ok) {
            throw new Error(`Failed to fetch GIF from storage: ${response.status}`);
          }
          const buffer = await response.arrayBuffer();
          if (!isMounted) return;

          const decoded = await decodeGif(buffer);
          if (!isMounted) return;

          gifPlayer = new GifPlayer(decoded);
          const firstFrame = gifPlayer.getCurrentFrame();
          if (firstFrame) {
            setAnimatedFrame(firstFrame.image);
          }

          gifPlayer.onFrameChange((_index, frame) => {
            if (isMounted) {
              setAnimatedFrame(frame.image);
            }
          });

          gifPlayer.play();
          setIsLoading(false);
        } catch (err) {
          if (!isMounted) return;
          console.warn('Failed to load animated GIF, falling back to static image loader:', err);
          // Fallback to static image loader
          loadStaticImage(imageUrl);
        }
      })();
    } else {
      // Standard static image / sticker loading
      loadStaticImage(imageUrl);
    }

    function loadStaticImage(url: string) {
      setIsLoading(true);
      if (typeof window === 'undefined' || typeof window.Image === 'undefined') {
        setIsLoading(false);
        return;
      }

      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!isMounted) return;
        setStaticImage(img);
        setIsLoading(false);
      };
      img.onerror = () => {
        if (!isMounted) return;
        setHasError(true);
        setIsLoading(false);
      };
      img.src = url;
    }

    return () => {
      isMounted = false;
      if (gifPlayer) {
        gifPlayer.destroy();
      }
    };
  }, [imageUrl, isGif]);

  // Selection & drag handlers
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
      width: Math.max(20, Math.round(object.width * scaleX)),
      height: Math.max(20, Math.round(object.height * scaleY)),
      rotation: Math.round(node.rotation()),
    });
  };

  const activeImage = isGif ? animatedFrame : staticImage;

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
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onDragEnd={handleDragEnd}
      onTransformEnd={handleTransformEnd}
    >
      {/* 1. Render Image or GIF frame if successfully loaded */}
      {activeImage && !hasError && (
        <KonvaImage
          image={activeImage as CanvasImageSource}
          x={0}
          y={0}
          width={object.width}
          height={object.height}
          cornerRadius={isSticker ? 8 : 0}
        />
      )}

      {/* 2. Loading State Placeholder */}
      {isLoading && (
        <Group x={0} y={0}>
          <Rect
            x={0}
            y={0}
            width={object.width}
            height={object.height}
            fill="#f3f4f6"
            stroke="#d1d5db"
            strokeWidth={1.5}
            dash={[4, 4]}
            cornerRadius={8}
          />
          <Text
            x={4}
            y={object.height / 2 - 8}
            width={object.width - 8}
            text={isGif ? '⏳ Loading GIF...' : '⏳ Loading...'}
            align="center"
            fontSize={12}
            fontFamily="Inter, sans-serif"
            fill="#6b7280"
          />
        </Group>
      )}

      {/* 3. Error State Placeholder */}
      {hasError && !isLoading && (
        <Group x={0} y={0}>
          <Rect
            x={0}
            y={0}
            width={object.width}
            height={object.height}
            fill="#fee2e2"
            stroke="#ef4444"
            strokeWidth={1.5}
            cornerRadius={8}
          />
          <Text
            x={4}
            y={object.height / 2 - 14}
            width={object.width - 8}
            text="⚠️ Failed to load"
            align="center"
            fontSize={12}
            fontFamily="Inter, sans-serif"
            fill="#b91c1c"
          />
        </Group>
      )}
    </Group>
  );
};
