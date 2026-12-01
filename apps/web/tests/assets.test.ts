import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateUploadFile,
  requestUploadUrl,
  uploadFileToPresignedUrl,
  completeAssetUpload,
  attachAssetToBoard,
  listUserAssets,
  uploadAndAttachAsset,
} from '../src/api/assets';
import {
  resolveAssetUrl,
  setCachedAssetUrl,
  clearAssetCache,
} from '../src/canvas/assetResolver';
import { setAccessToken } from '../src/api/client';

describe('Phase 11: Frontend Asset API and Validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAssetCache();
    setAccessToken('test-mock-token');
  });

  describe('validateUploadFile', () => {
    it('accepts valid JPEG, PNG, WebP, and GIF files within limits', () => {
      const validJpeg = { name: 'photo.jpg', type: 'image/jpeg', size: 1024 * 1024 };
      const validPng = { name: 'sticker.png', type: 'image/png', size: 2 * 1024 * 1024 };
      const validWebp = { name: 'graphic.webp', type: 'image/webp', size: 500 * 1024 };
      const validGif = { name: 'animation.gif', type: 'image/gif', size: 8 * 1024 * 1024 };

      const resJpeg = validateUploadFile(validJpeg as File, 'image');
      expect(resJpeg.valid).toBe(true);
      expect(resJpeg.mediaType).toBe('image');
      expect(resJpeg.contentType).toBe('image/jpeg');

      const resPng = validateUploadFile(validPng as File, 'sticker');
      expect(resPng.valid).toBe(true);
      expect(resPng.mediaType).toBe('sticker');

      const resWebp = validateUploadFile(validWebp as File, 'background');
      expect(resWebp.valid).toBe(true);
      expect(resWebp.mediaType).toBe('background');

      const resGif = validateUploadFile(validGif as File, 'image');
      expect(resGif.valid).toBe(true);
      expect(resGif.mediaType).toBe('gif');
    });

    it('strictly rejects SVG files for security', () => {
      const svgMime = { name: 'vector.svg', type: 'image/svg+xml', size: 5000 };
      const svgExt = { name: 'vector.svg', type: 'application/octet-stream', size: 5000 };

      const resMime = validateUploadFile(svgMime as File);
      expect(resMime.valid).toBe(false);
      expect(resMime.error).toContain('SVG');

      const resExt = validateUploadFile(svgExt as File);
      expect(resExt.valid).toBe(false);
      expect(resExt.error).toContain('SVG');
    });

    it('rejects unsupported MIME types', () => {
      const pdf = { name: 'document.pdf', type: 'application/pdf', size: 1000 };
      const video = { name: 'movie.mp4', type: 'video/mp4', size: 50000 };

      expect(validateUploadFile(pdf as File).valid).toBe(false);
      expect(validateUploadFile(video as File).valid).toBe(false);
    });

    it('rejects empty files', () => {
      const empty = { name: 'empty.png', type: 'image/png', size: 0 };
      const res = validateUploadFile(empty as File);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('empty');
    });

    it('enforces 10MB limit on standard images and 15MB limit on GIFs', () => {
      const oversizedJpeg = {
        name: 'huge.jpg',
        type: 'image/jpeg',
        size: 11 * 1024 * 1024, // 11MB > 10MB limit
      };
      const validGif12Mb = {
        name: 'animation.gif',
        type: 'image/gif',
        size: 12 * 1024 * 1024, // 12MB < 15MB limit
      };
      const oversizedGif = {
        name: 'huge.gif',
        type: 'image/gif',
        size: 16 * 1024 * 1024, // 16MB > 15MB limit
      };

      expect(validateUploadFile(oversizedJpeg as File).valid).toBe(false);
      expect(validateUploadFile(validGif12Mb as File).valid).toBe(true);
      expect(validateUploadFile(oversizedGif as File).valid).toBe(false);
    });
  });

  describe('Asset Upload API Workflow', () => {
    it('requestUploadUrl sends correct payload and returns intent', async () => {
      const mockResponse = {
        asset_id: '11111111-2222-3333-4444-555555555555',
        upload_url: 'https://r2.storage.example/bucket/object-key?put=true',
        object_key: 'assets/user/key/file.png',
        expires_in: 900,
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => mockResponse,
      });

      const res = await requestUploadUrl({
        filename: 'drawing.png',
        content_type: 'image/png',
        byte_size: 50000,
        media_type: 'image',
      });

      expect(res.asset_id).toBe('11111111-2222-3333-4444-555555555555');
      expect(res.upload_url).toBe(mockResponse.upload_url);
    });

    it('uploadFileToPresignedUrl executes direct PUT with correct headers', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
      });

      const fakeBlob = new Blob(['sample-image-bytes'], { type: 'image/png' });
      await uploadFileToPresignedUrl(
        'https://r2.storage.example/upload',
        fakeBlob,
        'image/png'
      );

      expect(global.fetch).toHaveBeenCalledWith(
        'https://r2.storage.example/upload',
        expect.objectContaining({
          method: 'PUT',
          headers: { 'Content-Type': 'image/png' },
          body: fakeBlob,
        })
      );
    });

    it('uploadFileToPresignedUrl throws if storage PUT fails', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
      });

      const fakeBlob = new Blob(['bytes'], { type: 'image/png' });
      await expect(
        uploadFileToPresignedUrl('https://r2.storage.example/fail', fakeBlob, 'image/png')
      ).rejects.toThrow('Direct upload to storage failed with status 403: Forbidden');
    });

    it('completeAssetUpload sends completion payload and receives ready asset', async () => {
      const mockAsset = {
        id: '11111111-2222-3333-4444-555555555555',
        owner_id: 'user-1',
        storage_provider: 'r2',
        bucket_name: 'test-bucket',
        object_key: 'test-key',
        original_filename: 'drawing.png',
        media_type: 'image',
        content_type: 'image/png',
        byte_size: 50000,
        width: 800,
        height: 600,
        is_animated: false,
        status: 'ready',
        url: 'https://cdn.example.com/drawing.png',
        created_at: new Date().toISOString(),
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => mockAsset,
      });

      const res = await completeAssetUpload('11111111-2222-3333-4444-555555555555', {
        width: 800,
        height: 600,
      });

      expect(res.id).toBe('11111111-2222-3333-4444-555555555555');
      expect(res.status).toBe('ready');
      expect(res.url).toBe('https://cdn.example.com/drawing.png');
    });

    it('attachAssetToBoard associates asset with board', async () => {
      const mockBoardAsset = {
        id: 'assoc-1',
        board_id: 'board-123',
        asset_id: 'asset-456',
        added_by_user_id: 'user-1',
        asset: {
          id: 'asset-456',
          status: 'ready',
        },
        created_at: new Date().toISOString(),
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => mockBoardAsset,
      });

      const res = await attachAssetToBoard('board-123', 'asset-456');
      expect(res.board_id).toBe('board-123');
      expect(res.asset_id).toBe('asset-456');
    });

    it('listUserAssets fetches ready user assets with optional media_type filter', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          items: [{ id: 'a1', media_type: 'sticker', original_filename: 'star.png' }],
          total: 1,
          page: 1,
          page_size: 50,
        }),
      });

      const res = await listUserAssets('sticker', 1, 50);
      expect(res.total).toBe(1);
      expect(res.items[0].id).toBe('a1');
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/assets?page=1&page_size=50&media_type=sticker',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('uploadAndAttachAsset runs full end-to-end orchestration', async () => {
      const readyAsset = {
        id: 'asset-e2e',
        owner_id: 'user-1',
        storage_provider: 'r2',
        bucket_name: 'test-bucket',
        object_key: 'key',
        original_filename: 'photo.webp',
        media_type: 'image',
        content_type: 'image/webp',
        byte_size: 4000,
        width: 400,
        height: 300,
        is_animated: false,
        status: 'ready',
        url: 'https://cdn.example.com/photo.webp',
        created_at: new Date().toISOString(),
      };

      global.fetch = vi.fn().mockImplementation((url: string, _init?: RequestInit) => {
        if (url.includes('/api/assets/upload-url')) {
          return Promise.resolve({
            ok: true,
            status: 201,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              asset_id: 'asset-e2e',
              upload_url: 'https://r2.storage.example/upload-endpoint',
              object_key: 'key',
              expires_in: 900,
            }),
          });
        }
        if (url.includes('upload-endpoint')) {
          return Promise.resolve({ ok: true, status: 200 });
        }
        if (url.includes('/api/assets/asset-e2e/complete')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => readyAsset,
          });
        }
        if (url.includes('/api/boards/board-test/assets')) {
          return Promise.resolve({
            ok: true,
            status: 201,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({ id: 'assoc-1', board_id: 'board-test', asset_id: 'asset-e2e', asset: readyAsset }),
          });
        }
        return Promise.reject(new Error(`Unexpected fetch URL: ${url}`));
      });

      const fakeFile = new File(['fake-webp-content'], 'photo.webp', { type: 'image/webp' });
      const asset = await uploadAndAttachAsset(fakeFile, 'board-test', 'image');

      expect(asset.id).toBe('asset-e2e');
      expect(asset.status).toBe('ready');
      expect(asset.url).toBe('https://cdn.example.com/photo.webp');
    });
  });

  describe('Asset URL Cache and Resolver', () => {
    it('immediately resolves synthetic placeholder IDs without network requests', async () => {
      global.fetch = vi.fn();

      const stickerUrl = await resolveAssetUrl('sticker-placeholder');
      expect(stickerUrl).toContain('data:image/svg+xml');
      expect(stickerUrl).toContain('Sticker');

      const imageUrl = await resolveAssetUrl('image-placeholder');
      expect(imageUrl).toContain('data:image/svg+xml');
      expect(imageUrl).toContain('Image');

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('fetches metadata from API and caches URL on first resolve', async () => {
      const mockAsset = {
        id: 'asset-100',
        url: 'https://cdn.example.com/asset-100.png',
        status: 'ready',
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => mockAsset,
      });

      // First call: fetches from network
      const url1 = await resolveAssetUrl('asset-100');
      expect(url1).toBe('https://cdn.example.com/asset-100.png');
      expect(global.fetch).toHaveBeenCalledTimes(1);

      // Second call: served from memory cache
      const url2 = await resolveAssetUrl('asset-100');
      expect(url2).toBe('https://cdn.example.com/asset-100.png');
      expect(global.fetch).toHaveBeenCalledTimes(1); // No new fetch
    });

    it('deduplicates simultaneous concurrent requests for the same asset', async () => {
      let resolveFetch: (val: any) => void;
      const fetchPromise = new Promise((resolve) => {
        resolveFetch = resolve;
      });

      global.fetch = vi.fn().mockReturnValue(fetchPromise);

      const p1 = resolveAssetUrl('asset-concurrent');
      const p2 = resolveAssetUrl('asset-concurrent');
      const p3 = resolveAssetUrl('asset-concurrent');

      // Release fetch
      resolveFetch!({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ id: 'asset-concurrent', url: 'https://cdn.example.com/c.png' }),
      });

      const [u1, u2, u3] = await Promise.all([p1, p2, p3]);
      expect(u1).toBe('https://cdn.example.com/c.png');
      expect(u2).toBe('https://cdn.example.com/c.png');
      expect(u3).toBe('https://cdn.example.com/c.png');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('allows manual seeding of cached asset URL', async () => {
      global.fetch = vi.fn();
      setCachedAssetUrl('asset-seeded', 'https://cdn.example.com/seeded.jpg');

      const url = await resolveAssetUrl('asset-seeded');
      expect(url).toBe('https://cdn.example.com/seeded.jpg');
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });
});
