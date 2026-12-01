/**
 * In-memory asset URL cache and resolver (Phase 11).
 *
 * Maps canonical asset UUIDs stored in the canvas document to authorized,
 * time-limited download URLs from Cloudflare R2 / S3 storage.
 */

import { getAssetMetadata, AssetResponse } from '../api/assets';

interface CachedAssetEntry {
  url: string;
  asset?: AssetResponse;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const assetCache = new Map<string, CachedAssetEntry>();
const pendingFetches = new Map<string, Promise<string | null>>();

/**
 * Generate a friendly SVG data URL for test/placeholder IDs.
 */
function createPlaceholderDataUrl(label: string, color: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150" viewBox="0 0 200 150">
    <rect width="200" height="150" rx="10" fill="${bg}" stroke="${color}" stroke-width="2"/>
    <text x="100" y="80" font-family="Inter, sans-serif" font-size="16" font-weight="600" fill="${color}" text-anchor="middle">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Resolves an asset ID to an authorized, playable display URL.
 * Checks memory cache first; if expired or missing, calls FastAPI to fetch fresh metadata.
 */
export async function resolveAssetUrl(assetId: string): Promise<string | null> {
  if (!assetId) return null;

  // Handle synthetic placeholder IDs gracefully
  if (assetId === 'sticker-placeholder') {
    return createPlaceholderDataUrl('⭐ Sticker', '#d97706', '#fef3c7');
  }
  if (assetId === 'image-placeholder') {
    return createPlaceholderDataUrl('🖼️ Image', '#4f46e5', '#e0e7ff');
  }
  if (assetId.startsWith('data:') || assetId.startsWith('blob:') || assetId.startsWith('http')) {
    return assetId;
  }

  // 1. Check in-memory cache
  const cached = assetCache.get(assetId);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.url;
  }

  // 2. Deduplicate simultaneous pending requests for the same asset
  const existingFetch = pendingFetches.get(assetId);
  if (existingFetch) {
    return existingFetch;
  }

  const fetchPromise = (async () => {
    try {
      const asset = await getAssetMetadata(assetId);
      if (asset && asset.url) {
        assetCache.set(assetId, {
          url: asset.url,
          asset,
          expiresAt: now + CACHE_TTL_MS,
        });
        return asset.url;
      }
      return null;
    } catch (err) {
      console.warn(`Failed to resolve asset metadata for "${assetId}":`, err);
      return null;
    } finally {
      pendingFetches.delete(assetId);
    }
  })();

  pendingFetches.set(assetId, fetchPromise);
  return fetchPromise;
}

/**
 * Resolves full asset metadata record.
 */
export async function resolveAsset(assetId: string): Promise<AssetResponse | null> {
  const cached = assetCache.get(assetId);
  if (cached && cached.asset) {
    return cached.asset;
  }

  try {
    const asset = await getAssetMetadata(assetId);
    if (asset && asset.url) {
      assetCache.set(assetId, {
        url: asset.url,
        asset,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
    }
    return asset;
  } catch (err) {
    console.warn(`Failed to resolve asset for "${assetId}":`, err);
    return null;
  }
}

/**
 * Manually register an asset into cache (e.g. immediately after upload).
 */
export function setCachedAssetUrl(
  assetId: string,
  url: string,
  asset?: AssetResponse
): void {
  assetCache.set(assetId, {
    url,
    asset,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

/**
 * Clear cache (e.g. on logout or for test suites).
 */
export function clearAssetCache(): void {
  assetCache.clear();
  pendingFetches.clear();
}
