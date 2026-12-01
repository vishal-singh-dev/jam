/**
 * Asset API client and validation utilities (Phase 11).
 *
 * Implements client-side file validation, presigned R2 upload workflow,
 * upload completion verification, board asset association, and asset metadata retrieval.
 */

import { apiClient } from './client';

export interface UploadUrlRequest {
  filename: string;
  content_type: string;
  byte_size: number;
  media_type: 'image' | 'gif' | 'sticker' | 'background';
}

export interface UploadUrlResponse {
  asset_id: string;
  upload_url: string;
  object_key: string;
  expires_in: number;
}

export interface AssetCompleteRequest {
  width?: number;
  height?: number;
  checksum_sha256?: string;
}

export interface AssetResponse {
  id: string;
  owner_id: string;
  storage_provider: string;
  bucket_name: string;
  object_key: string;
  original_filename: string;
  media_type: string;
  content_type: string;
  byte_size: number;
  width?: number | null;
  height?: number | null;
  checksum_sha256?: string | null;
  is_animated: boolean;
  status: string;
  url?: string | null;
  created_at: string;
}

export interface AssetListResponse {
  items: AssetResponse[];
  total: number;
  page: number;
  page_size: number;
}

export interface BoardAssetResponse {
  id: string;
  board_id: string;
  asset_id: string;
  added_by_user_id: string;
  asset: AssetResponse;
  created_at: string;
}

export interface BoardAssetListResponse {
  items: BoardAssetResponse[];
  total: number;
}

/**
 * Supported MIME types and size limits per specification:
 * - JPEG, PNG, WebP: Max 10 MiB (10,485,760 bytes)
 * - Animated GIF: Max 15 MiB (15,728,640 bytes)
 * - SVG is explicitly disabled for security
 */
export const ALLOWED_MIME_TYPES: Record<string, { ext: string[]; maxSize: number }> = {
  'image/jpeg': { ext: ['.jpg', '.jpeg'], maxSize: 10 * 1024 * 1024 },
  'image/png': { ext: ['.png'], maxSize: 10 * 1024 * 1024 },
  'image/webp': { ext: ['.webp'], maxSize: 10 * 1024 * 1024 },
  'image/gif': { ext: ['.gif'], maxSize: 15 * 1024 * 1024 },
};

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  mediaType: 'image' | 'gif' | 'sticker' | 'background';
  contentType: string;
}

/**
 * Client-side file validation before requesting presigned URL.
 * Backend remains authoritative, but client provides immediate, helpful feedback.
 */
export function validateUploadFile(
  file: File | { name: string; type: string; size: number },
  targetCategory: 'image' | 'sticker' | 'background' = 'image'
): FileValidationResult {
  const mime = file.type.toLowerCase().trim();

  // 1. Explicit SVG rejection
  if (mime === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    return {
      valid: false,
      error: 'SVG uploads are disabled for security reasons. Please use PNG, JPEG, WebP, or GIF.',
      mediaType: 'image',
      contentType: mime,
    };
  }

  // 2. Validate allowed MIME types
  const config = ALLOWED_MIME_TYPES[mime];
  if (!config) {
    const allowed = Object.keys(ALLOWED_MIME_TYPES).join(', ');
    return {
      valid: false,
      error: `Unsupported file type "${mime || 'unknown'}". Allowed formats: ${allowed}.`,
      mediaType: 'image',
      contentType: mime,
    };
  }

  // 3. Validate size limit
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'File is empty.',
      mediaType: 'image',
      contentType: mime,
    };
  }

  if (file.size > config.maxSize) {
    const maxMb = Math.round(config.maxSize / (1024 * 1024));
    return {
      valid: false,
      error: `File size exceeds the ${maxMb}MB limit for ${mime}. (Current size: ${(file.size / (1024 * 1024)).toFixed(2)}MB)`,
      mediaType: 'image',
      contentType: mime,
    };
  }

  // 4. Resolve mediaType category
  const isGif = mime === 'image/gif';
  let mediaType: 'image' | 'gif' | 'sticker' | 'background';
  if (targetCategory === 'sticker') {
    mediaType = 'sticker';
  } else if (targetCategory === 'background') {
    mediaType = 'background';
  } else {
    mediaType = isGif ? 'gif' : 'image';
  }

  return {
    valid: true,
    mediaType,
    contentType: mime,
  };
}

/**
 * Extract image natural dimensions (width and height).
 */
export function getImageDimensions(
  file: File | Blob
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.Image !== 'undefined') {
      const url = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({
          width: img.naturalWidth || 300,
          height: img.naturalHeight || 300,
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 300, height: 300 });
      };
      img.src = url;
    } else {
      resolve({ width: 300, height: 300 });
    }
  });
}

/**
 * Step 1: Request presigned R2 upload PUT URL from FastAPI.
 */
export async function requestUploadUrl(
  payload: UploadUrlRequest
): Promise<UploadUrlResponse> {
  return apiClient<UploadUrlResponse>('/api/assets/upload-url', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Step 2: Upload file directly to Cloudflare R2 / S3 via presigned PUT URL.
 */
export async function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: File | Blob,
  contentType: string
): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: file,
  });

  if (!response.ok) {
    throw new Error(
      `Direct upload to storage failed with status ${response.status}: ${response.statusText}`
    );
  }
}

/**
 * Step 3: Complete and verify asset upload against storage.
 */
export async function completeAssetUpload(
  assetId: string,
  payload: AssetCompleteRequest
): Promise<AssetResponse> {
  return apiClient<AssetResponse>(`/api/assets/${assetId}/complete`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Step 4: Associate a ready asset with a board.
 */
export async function attachAssetToBoard(
  boardId: string,
  assetId: string
): Promise<BoardAssetResponse> {
  return apiClient<BoardAssetResponse>(`/api/boards/${boardId}/assets`, {
    method: 'POST',
    body: JSON.stringify({ asset_id: assetId }),
  });
}

/**
 * Retrieve metadata and fresh presigned/public download URL for an asset.
 */
export async function getAssetMetadata(assetId: string): Promise<AssetResponse> {
  return apiClient<AssetResponse>(`/api/assets/${assetId}`, {
    method: 'GET',
  });
}

/**
 * List all assets attached to a board.
 */
export async function listBoardAssets(boardId: string): Promise<BoardAssetResponse[]> {
  const res = await apiClient<BoardAssetListResponse>(`/api/boards/${boardId}/assets`, {
    method: 'GET',
  });
  return res.items;
}

/**
 * List ready assets owned by the current user.
 */
export async function listUserAssets(
  mediaType?: 'image' | 'gif' | 'sticker' | 'background',
  page = 1,
  pageSize = 50
): Promise<AssetListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (mediaType) {
    params.set('media_type', mediaType);
  }
  return apiClient<AssetListResponse>(`/api/assets?${params.toString()}`, {
    method: 'GET',
  });
}

/**
 * High-level orchestration pipeline:
 * Validates file -> Measures dimensions -> Gets Presigned PUT URL -> Uploads to R2 ->
 * Completes upload verification -> Associates with board -> Returns ready AssetResponse.
 */
export async function uploadAndAttachAsset(
  file: File,
  boardId: string,
  targetCategory: 'image' | 'sticker' | 'background' = 'image'
): Promise<AssetResponse> {
  // 1. Client-side validation
  const validation = validateUploadFile(file, targetCategory);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid file for upload');
  }

  // 2. Measure dimensions
  const dimensions = await getImageDimensions(file);

  // 3. Request presigned upload URL
  const uploadIntent = await requestUploadUrl({
    filename: file.name,
    content_type: validation.contentType,
    byte_size: file.size,
    media_type: validation.mediaType,
  });

  // 4. Upload file directly to R2 / storage
  await uploadFileToPresignedUrl(
    uploadIntent.upload_url,
    file,
    validation.contentType
  );

  // 5. Complete and verify upload
  const readyAsset = await completeAssetUpload(uploadIntent.asset_id, {
    width: dimensions.width,
    height: dimensions.height,
  });

  // 6. Attach to board
  if (boardId) {
    try {
      await attachAssetToBoard(boardId, readyAsset.id);
    } catch (attachErr) {
      console.warn('Failed to attach asset to board, but asset is uploaded:', attachErr);
    }
  }

  return readyAsset;
}
