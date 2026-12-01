/**
 * Integration & Unit Tests for Phase 13: Frontend Hocuspocus Connection & Live Sync.
 *
 * Spins up an in-process CollaborationServer (Hocuspocus) on an ephemeral port and
 * tests real WebSocket synchronization using `createBoardCollaborationProvider` and
 * Phase 12 `yjsDoc.ts` helpers.
 *
 * Covers:
 * 1. Document naming (`board:{boardId}`) and invalid ID rejection
 * 2. Token caching and automatic renewal on expiration / invalidation
 * 3. Live text sync between two clients
 * 4. Live sticker and image sync between two clients
 * 5. Live background color & custom background image sync
 * 6. Board room isolation (board-A edits never leak to board-B)
 * 7. Unauthorized token rejection
 * 8. Disconnect, expired token renewal, and reconnect recovery
 * 9. Viewer read-only enforcement
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { CollaborationServer } from '../../collaboration/src/server';
import { createTestCollaborationToken } from '../../collaboration/src/auth';
import {
  createBoardCollaborationProvider,
  getBoardDocumentName,
  getCollaborationWsUrl,
} from '../src/canvas/collaborationProvider';
import {
  LOCAL_ORIGIN,
  addCanvasObject,
  extractObjectsSnapshot,
  extractSettingsSnapshot,
  initializeBoardDoc,
  setBoardSettings,
  updateCanvasObject,
} from '../src/canvas/yjsDoc';
import {
  ImageCanvasObject,
  StickerCanvasObject,
  TextCanvasObject,
} from '../src/canvas/types';
import { CollaborationTokenResponse } from '../src/api/types';

const TEST_SECRET = 'phase13-test-collab-secret-min-32-chars!!';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5000,
  intervalMs = 40
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`);
    }
    await sleep(intervalMs);
  }
}

function makeTokenResponse(
  userId: string,
  boardId: string,
  role: 'owner' | 'editor' | 'viewer',
  expiresInSeconds = 3600
): CollaborationTokenResponse {
  const token = createTestCollaborationToken(
    { userId, boardId, role, expiresInSeconds },
    TEST_SECRET
  );
  return {
    token,
    token_type: 'Bearer',
    expires_in: expiresInSeconds,
    board_id: boardId,
    role,
  };
}

describe('Phase 13: Frontend Hocuspocus Connection & Live Sync', () => {
  let server: CollaborationServer;
  let wsUrl: string;

  beforeAll(async () => {
    server = new CollaborationServer({
      config: {
        port: 0,
        environment: 'testing',
        secret: TEST_SECRET,
        tokenIssuer: 'whiteboard-api',
        tokenAudience: 'whiteboard-collaboration',
        allowedOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      },
      quiet: true,
      allowAnonymous: false,
    });
    await server.start();
    wsUrl = `ws://127.0.0.1:${server.getPort()}`;
  });

  afterAll(async () => {
    await server.stop();
  });

  describe('Document Naming & Token Renewal Unit Logic', () => {
    it('formats canonical board:{boardId} names and rejects invalid IDs', () => {
      expect(getBoardDocumentName('board-123')).toBe('board:board-123');
      expect(getBoardDocumentName('  abc_XYZ-9  ')).toBe('board:abc_XYZ-9');
      expect(() => getBoardDocumentName('')).toThrow();
      expect(() => getBoardDocumentName('../etc/passwd')).toThrow();
      expect(() => getBoardDocumentName('board:nested')).toThrow();
    });

    it('resolves default WebSocket URL in non-browser environment', () => {
      expect(getCollaborationWsUrl()).toBe('ws://localhost:1234');
    });

    it('caches valid tokens and renews when expired or invalidated', async () => {
      const doc = new Y.Doc();
      const fetchToken = vi
        .fn()
        .mockResolvedValueOnce(makeTokenResponse('u1', 'b1', 'editor', 3600))
        .mockResolvedValueOnce(makeTokenResponse('u1', 'b1', 'editor', 3600));

      const client = createBoardCollaborationProvider({
        boardId: 'b1',
        doc,
        wsUrl,
        autoConnect: false,
        fetchToken,
        WebSocketPolyfill: WebSocket,
      });

      const t1 = await client.getToken();
      const t2 = await client.getToken();
      expect(t1).toBe(t2);
      expect(fetchToken).toHaveBeenCalledTimes(1);

      // Invalidate token -> forces renewal on next getToken()
      client.invalidateToken();
      const t3 = await client.getToken();
      expect(t3).toBeTruthy();
      expect(fetchToken).toHaveBeenCalledTimes(2);

      client.destroy();
    });

    it('proactively renews token when within expiration buffer', async () => {
      const doc = new Y.Doc();
      // Initial token expires in 30s (< 60s refresh buffer)
      const shortLivedInitial = makeTokenResponse('u1', 'b1', 'editor', 30);
      const renewed = makeTokenResponse('u1', 'b1', 'editor', 3600);
      const fetchToken = vi.fn().mockResolvedValue(renewed);

      const client = createBoardCollaborationProvider({
        boardId: 'b1',
        doc,
        wsUrl,
        initialToken: shortLivedInitial,
        autoConnect: false,
        fetchToken,
        WebSocketPolyfill: WebSocket,
      });

      const token = await client.getToken();
      expect(token).toBe(renewed.token);
      expect(fetchToken).toHaveBeenCalledTimes(1);

      client.destroy();
    });
  });

  describe('Live Multi-Client WebSocket Synchronization', () => {
    it('syncs text, sticker, image, and background changes live between two clients', async () => {
      const boardId = 'live-sync-board-1';
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      initializeBoardDoc(docA);
      initializeBoardDoc(docB);

      let syncedA = false;
      let syncedB = false;

      const clientA = createBoardCollaborationProvider({
        boardId,
        doc: docA,
        wsUrl,
        initialToken: makeTokenResponse('user-a', boardId, 'owner'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          syncedA = s;
        },
      });

      const clientB = createBoardCollaborationProvider({
        boardId,
        doc: docB,
        wsUrl,
        initialToken: makeTokenResponse('user-b', boardId, 'editor'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          syncedB = s;
        },
      });

      await waitForCondition(() => syncedA && syncedB);

      // 1. User A adds and edits a Text object -> User B receives it live
      const textObj: TextCanvasObject = {
        id: 'text-live-1',
        type: 'text',
        x: 100,
        y: 120,
        width: 220,
        height: 48,
        rotation: 0,
        content: 'Hello from User A',
        fontFamily: 'Inter, sans-serif',
        fontSize: 20,
        fill: '#111827',
      };
      addCanvasObject(docA, textObj, LOCAL_ORIGIN);

      await waitForCondition(
        () => Boolean(extractObjectsSnapshot(docB)['text-live-1'])
      );
      expect(
        (extractObjectsSnapshot(docB)['text-live-1'] as TextCanvasObject).content
      ).toBe('Hello from User A');

      updateCanvasObject(docA, 'text-live-1', { content: 'Updated by User A' }, LOCAL_ORIGIN);
      await waitForCondition(
        () =>
          (extractObjectsSnapshot(docB)['text-live-1'] as TextCanvasObject | undefined)
            ?.content === 'Updated by User A'
      );

      // 2. User B adds a Sticker and an Animated GIF Image -> User A receives them live
      const stickerObj: StickerCanvasObject = {
        id: 'sticker-live-1',
        type: 'sticker',
        x: 300,
        y: 200,
        width: 100,
        height: 100,
        rotation: 0,
        assetId: 'asset-sticker-uuid',
        mediaType: 'sticker',
      };
      const gifObj: ImageCanvasObject = {
        id: 'gif-live-1',
        type: 'image',
        x: 450,
        y: 250,
        width: 200,
        height: 150,
        rotation: 0,
        assetId: 'asset-gif-uuid',
        mediaType: 'gif',
        isAnimated: true,
      };
      addCanvasObject(docB, stickerObj, LOCAL_ORIGIN);
      addCanvasObject(docB, gifObj, LOCAL_ORIGIN);

      await waitForCondition(
        () =>
          Boolean(extractObjectsSnapshot(docA)['sticker-live-1']) &&
          Boolean(extractObjectsSnapshot(docA)['gif-live-1'])
      );
      expect(extractObjectsSnapshot(docA)['gif-live-1'].type).toBe('image');

      // 3. User A changes background color & custom background image -> User B sees it live
      setBoardSettings(
        docA,
        {
          backgroundColor: '#1e293b',
          backgroundImageAssetId: 'bg-asset-uuid',
        },
        LOCAL_ORIGIN
      );

      await waitForCondition(
        () => extractSettingsSnapshot(docB).backgroundColor === '#1e293b'
      );
      expect(extractSettingsSnapshot(docB).backgroundImageAssetId).toBe('bg-asset-uuid');

      clientA.destroy();
      clientB.destroy();
    });

    it('isolates documents by board ID so edits never leak across boards', async () => {
      const docBoard1 = new Y.Doc();
      const docBoard2 = new Y.Doc();
      let synced1 = false;
      let synced2 = false;

      const client1 = createBoardCollaborationProvider({
        boardId: 'isolated-board-1',
        doc: docBoard1,
        wsUrl,
        initialToken: makeTokenResponse('user-1', 'isolated-board-1', 'owner'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          synced1 = s;
        },
      });

      const client2 = createBoardCollaborationProvider({
        boardId: 'isolated-board-2',
        doc: docBoard2,
        wsUrl,
        initialToken: makeTokenResponse('user-2', 'isolated-board-2', 'owner'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          synced2 = s;
        },
      });

      await waitForCondition(() => synced1 && synced2);

      addCanvasObject(
        docBoard1,
        {
          id: 'secret-obj-1',
          type: 'text',
          x: 10,
          y: 10,
          width: 100,
          height: 30,
          rotation: 0,
          content: 'Board 1 Only',
          fontFamily: 'Inter',
          fontSize: 16,
          fill: '#000',
        },
        LOCAL_ORIGIN
      );

      await sleep(250);
      expect(extractObjectsSnapshot(docBoard2)['secret-obj-1']).toBeUndefined();

      client1.destroy();
      client2.destroy();
    });

    it('rejects unauthorized or wrong-board tokens and surfaces error status', async () => {
      const doc = new Y.Doc();
      let authError: string | null = null;
      let status = 'connecting';

      // Token issued for wrong-board, attempting to open target-board
      const wrongBoardToken = makeTokenResponse('attacker', 'wrong-board', 'editor');

      const client = createBoardCollaborationProvider({
        boardId: 'target-board',
        doc,
        wsUrl,
        initialToken: wrongBoardToken,
        fetchToken: async () => wrongBoardToken,
        WebSocketPolyfill: WebSocket,
        onStatusChange: (s) => {
          status = s;
        },
        onError: (err) => {
          if (err) authError = err;
        },
      });

      await waitForCondition(() => status === 'error' && authError !== null);
      expect(authError).toBeTruthy();

      client.destroy();
    });

    it('renews expired token on reconnect and catches up on missed updates', async () => {
      const boardId = 'reconnect-board-1';
      const docEditor = new Y.Doc();
      const docReconnecting = new Y.Doc();

      let editorSynced = false;
      const editorClient = createBoardCollaborationProvider({
        boardId,
        doc: docEditor,
        wsUrl,
        initialToken: makeTokenResponse('editor-1', boardId, 'editor'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          editorSynced = s;
        },
      });

      await waitForCondition(() => editorSynced);

      // Simulate client starting with an expired token, then fetchToken returns a valid one on reconnect
      const expiredToken = createTestCollaborationToken(
        { userId: 'reconnector', boardId, role: 'editor', expiresInSeconds: -10 },
        TEST_SECRET
      );
      const validRenewedToken = makeTokenResponse('reconnector', boardId, 'editor', 3600);
      const fetchToken = vi.fn().mockResolvedValue(validRenewedToken);

      let reconnectorStatus = 'connecting';
      let reconnectorSynced = false;

      const reconnectingClient = createBoardCollaborationProvider({
        boardId,
        doc: docReconnecting,
        wsUrl,
        initialToken: {
          token: expiredToken,
          token_type: 'Bearer',
          expires_in: 3600, // Pretend client thought it wasn't expired until server rejects it
          board_id: boardId,
          role: 'editor',
        },
        fetchToken,
        WebSocketPolyfill: WebSocket,
        onStatusChange: (s) => {
          reconnectorStatus = s;
        },
        onSynced: (s) => {
          reconnectorSynced = s;
        },
      });

      // Server rejects expired token -> client invalidates token and sets error status
      await waitForCondition(() => reconnectorStatus === 'error');

      // While disconnected, editor adds an object
      addCanvasObject(
        docEditor,
        {
          id: 'missed-while-offline',
          type: 'text',
          x: 50,
          y: 50,
          width: 150,
          height: 40,
          rotation: 0,
          content: 'Created while offline',
          fontFamily: 'Inter',
          fontSize: 18,
          fill: '#111827',
        },
        LOCAL_ORIGIN
      );

      // Trigger reconnect -> fetches fresh token and syncs missed object
      reconnectingClient.reconnect();

      await waitForCondition(
        () =>
          reconnectorSynced &&
          Boolean(extractObjectsSnapshot(docReconnecting)['missed-while-offline'])
      );
      expect(fetchToken).toHaveBeenCalled();

      editorClient.destroy();
      reconnectingClient.destroy();
    });

    it('allows viewer to receive live updates while server rejects viewer mutations', async () => {
      const boardId = 'viewer-readonly-board';
      const docEditor = new Y.Doc();
      const docViewer = new Y.Doc();
      let editorSynced = false;
      let viewerSynced = false;

      const editorClient = createBoardCollaborationProvider({
        boardId,
        doc: docEditor,
        wsUrl,
        initialToken: makeTokenResponse('editor-1', boardId, 'editor'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          editorSynced = s;
        },
      });

      const viewerClient = createBoardCollaborationProvider({
        boardId,
        doc: docViewer,
        wsUrl,
        initialToken: makeTokenResponse('viewer-1', boardId, 'viewer'),
        WebSocketPolyfill: WebSocket,
        onSynced: (s) => {
          viewerSynced = s;
        },
      });

      await waitForCondition(() => editorSynced && viewerSynced);

      // Editor adds object -> viewer receives it
      addCanvasObject(
        docEditor,
        {
          id: 'editor-obj',
          type: 'text',
          x: 20,
          y: 20,
          width: 120,
          height: 30,
          rotation: 0,
          content: 'Visible to viewer',
          fontFamily: 'Inter',
          fontSize: 16,
          fill: '#000',
        },
        LOCAL_ORIGIN
      );
      await waitForCondition(() => Boolean(extractObjectsSnapshot(docViewer)['editor-obj']));

      // Viewer attempts direct Y.Doc mutation -> server drops it, editor never sees it
      addCanvasObject(
        docViewer,
        {
          id: 'viewer-hack-obj',
          type: 'text',
          x: 0,
          y: 0,
          width: 100,
          height: 30,
          rotation: 0,
          content: 'Should not sync',
          fontFamily: 'Inter',
          fontSize: 14,
          fill: '#f00',
        },
        LOCAL_ORIGIN
      );

      await sleep(250);
      expect(extractObjectsSnapshot(docEditor)['viewer-hack-obj']).toBeUndefined();

      editorClient.destroy();
      viewerClient.destroy();
    });
  });
});
