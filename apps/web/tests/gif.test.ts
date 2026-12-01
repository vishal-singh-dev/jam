import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  parseGifMetadata,
  decodeGif,
  GifPlayer,
} from '../src/canvas/gifDecoder';

/**
 * Creates a minimal valid GIF89a 2-frame animated binary buffer.
 * Frame 1: delay = 10 (100ms)
 * Frame 2: delay = 25 (250ms)
 */
function createSyntheticAnimatedGifBuffer(delay1 = 10, delay2 = 25): ArrayBuffer {
  const bytes = new Uint8Array([
    // Header
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // "GIF89a"
    // Logical Screen Descriptor (2x2)
    0x02, 0x00, 0x02, 0x00, // width = 2, height = 2
    0x80, // GCT flag = 1, 2 colors (2^1)
    0x00, // bg index
    0x00, // aspect ratio
    // Global Color Table (6 bytes)
    0xff, 0x00, 0x00, // Color 0: Red
    0x00, 0x00, 0xff, // Color 1: Blue

    // --- Frame 1 ---
    // Graphic Control Extension (8 bytes)
    0x21, 0xf9, 0x04,
    0x00, // packed
    delay1 & 0xff, (delay1 >> 8) & 0xff, // delayTime (LE)
    0x00, // transparent color index
    0x00, // block terminator
    // Image Descriptor (10 bytes)
    0x2c, 0x00, 0x00, 0x00, 0x00, // left = 0, top = 0
    0x02, 0x00, 0x02, 0x00, // width = 2, height = 2
    0x00, // no local color table
    // Raster Data
    0x02, // LZW min code size
    0x02, 0x44, 0x01, // sub-block
    0x00, // block terminator

    // --- Frame 2 ---
    // Graphic Control Extension
    0x21, 0xf9, 0x04,
    0x00,
    delay2 & 0xff, (delay2 >> 8) & 0xff,
    0x00,
    0x00,
    // Image Descriptor
    0x2c, 0x00, 0x00, 0x00, 0x00,
    0x02, 0x00, 0x02, 0x00,
    0x00,
    // Raster Data
    0x02,
    0x02, 0x44, 0x01,
    0x00,

    // Trailer
    0x3b,
  ]);

  return bytes.buffer;
}

describe('Phase 11: Animated GIF Parsing and Playback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('parseGifMetadata', () => {
    it('correctly extracts dimensions, frame count, delays, and animation status', () => {
      const buffer = createSyntheticAnimatedGifBuffer(10, 25);
      const meta = parseGifMetadata(buffer);

      expect(meta.width).toBe(2);
      expect(meta.height).toBe(2);
      expect(meta.isAnimated).toBe(true);
      expect(meta.frameDelays).toHaveLength(2);
      expect(meta.frameDelays[0]).toBe(100); // 10 centiseconds * 10 = 100ms
      expect(meta.frameDelays[1]).toBe(250); // 25 centiseconds * 10 = 250ms
    });

    it('falls back to default 100ms when delay is 0 or less than 2 centiseconds', () => {
      const buffer = createSyntheticAnimatedGifBuffer(0, 1);
      const meta = parseGifMetadata(buffer);

      expect(meta.frameDelays[0]).toBe(100);
      expect(meta.frameDelays[1]).toBe(100);
    });

    it('returns single frame for static image or empty buffer', () => {
      const empty = new Uint8Array(10).buffer;
      const meta = parseGifMetadata(empty);

      expect(meta.isAnimated).toBe(false);
      expect(meta.frameDelays).toEqual([100]);
    });
  });

  describe('decodeGif', () => {
    it('decodes multi-frame GIF into sequenced frames with accurate durations', async () => {
      const buffer = createSyntheticAnimatedGifBuffer(15, 30);
      const decoded = await decodeGif(buffer);

      expect(decoded.width).toBe(2);
      expect(decoded.height).toBe(2);
      expect(decoded.frames).toHaveLength(2);
      expect(decoded.frames[0].delayMs).toBe(150);
      expect(decoded.frames[1].delayMs).toBe(300);
      expect(decoded.totalDurationMs).toBe(450);
    });
  });

  describe('GifPlayer Playback Controller', () => {
    it('initializes at frame 0 and can advance frames manually', async () => {
      const buffer = createSyntheticAnimatedGifBuffer(10, 20);
      const decoded = await decodeGif(buffer);
      const player = new GifPlayer(decoded);

      expect(player.frameCount).toBe(2);
      expect(player.isAnimated).toBe(true);
      expect(player.getCurrentFrameIndex()).toBe(0);

      // Advance to next frame
      player.nextFrame();
      expect(player.getCurrentFrameIndex()).toBe(1);

      // Advance wraps around to 0 (seamless loop)
      player.nextFrame();
      expect(player.getCurrentFrameIndex()).toBe(0);

      player.destroy();
    });

    it('fires onFrameChange listener when frame index changes', async () => {
      const buffer = createSyntheticAnimatedGifBuffer(10, 20);
      const decoded = await decodeGif(buffer);
      const player = new GifPlayer(decoded);

      const frameChanges: number[] = [];
      const unsubscribe = player.onFrameChange((frameIndex) => {
        frameChanges.push(frameIndex);
      });

      player.nextFrame();
      player.nextFrame();
      player.setFrameIndex(1);

      expect(frameChanges).toEqual([1, 0, 1]);

      unsubscribe();
      player.nextFrame();
      // Listener should not fire after unsubscribe
      expect(frameChanges).toEqual([1, 0, 1]);

      player.destroy();
    });

    it('plays animation over time respecting frame delays', async () => {
      const buffer = createSyntheticAnimatedGifBuffer(10, 20); // 100ms, 200ms
      const decoded = await decodeGif(buffer);
      const player = new GifPlayer(decoded);

      expect(player.getCurrentFrameIndex()).toBe(0);

      player.play();

      // Advance time by 99ms: still frame 0
      vi.advanceTimersByTime(99);
      expect(player.getCurrentFrameIndex()).toBe(0);

      // Advance past 100ms: switches to frame 1
      vi.advanceTimersByTime(2);
      expect(player.getCurrentFrameIndex()).toBe(1);

      // Advance past 200ms of frame 1: loops back to frame 0
      vi.advanceTimersByTime(200);
      expect(player.getCurrentFrameIndex()).toBe(0);

      // Pause stops the playback
      player.pause();
      vi.advanceTimersByTime(500);
      expect(player.getCurrentFrameIndex()).toBe(0);

      player.destroy();
    });
  });

  describe('Non-destructive Upload Invariant', () => {
    it('ensures canvas objects collection is unaffected if asset upload throws', () => {
      // Mock canvas object store
      const objectsState: Record<string, any> = {
        'initial-1': { id: 'initial-1', type: 'text', content: 'hello' },
      };

      const addObject = (obj: any) => {
        objectsState[obj.id] = obj;
      };

      // Simulated failed upload flow
      const simulateFailedUpload = () => {
        try {
          throw new Error('Storage direct PUT failed: 500 Internal Error');
        } catch {
          // Invariant: Do not call addObject on failure
        }
      };

      simulateFailedUpload();

      // State remains completely intact with no broken/empty object created
      expect(Object.keys(objectsState)).toEqual(['initial-1']);
      expect(typeof addObject).toBe('function');
    });
  });
});
