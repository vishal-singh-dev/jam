/**
 * Canvas Data Models, Discriminated Unions, and State Definitions (Phase 10).
 *
 * Designed to mirror canonical Yjs document schema (Phase 8) so local in-memory
 * state adapter is 1:1 replaceable by Yjs synchronization in Phase 12.
 */

export type CanvasObjectType = 'text' | 'shape' | 'sticker' | 'image' | 'draw';

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'draw'
  | 'text'
  | 'rectangle'
  | 'circle'
  | 'star'
  | 'arrow'
  | 'line'
  | 'sticker'
  | 'image';

export interface BaseCanvasObject {
  id: string;
  type: CanvasObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity?: number;
  zIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TextCanvasObject extends BaseCanvasObject {
  type: 'text';
  content: string;
  fontFamily: string;
  fontSize: number;
  fill: string;
  textAlign?: 'left' | 'center' | 'right';
  fontStyle?: 'normal' | 'italic' | 'bold';
}

export type ShapeKind = 'rectangle' | 'circle' | 'line' | 'star' | 'arrow';

export interface ShapeCanvasObject extends BaseCanvasObject {
  type: 'shape';
  shapeType: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface StickerCanvasObject extends BaseCanvasObject {
  type: 'sticker';
  assetId: string;
  mediaType: 'sticker';
  isAnimated?: boolean;
}

export interface ImageCanvasObject extends BaseCanvasObject {
  type: 'image';
  assetId: string;
  mediaType: 'image' | 'gif';
  isAnimated?: boolean;
}

export interface DrawCanvasObject extends BaseCanvasObject {
  type: 'draw';
  points: number[];
  stroke: string;
  strokeWidth: number;
  tension?: number;
}

export type CanvasObject =
  | TextCanvasObject
  | ShapeCanvasObject
  | StickerCanvasObject
  | ImageCanvasObject
  | DrawCanvasObject;

export interface CanvasSettings {
  backgroundColor: string;
  gridEnabled: boolean;
  gridSize: number;
  width?: number;
  height?: number;
  backgroundImageAssetId?: string;
}

export interface ViewportState {
  x: number;
  y: number;
  scale: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LayerAction = 'bringToFront' | 'sendToBack' | 'bringForward' | 'sendBackward';
