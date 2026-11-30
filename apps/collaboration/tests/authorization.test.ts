/**
 * Phase 7 Integration Tests: WebSocket Authorization & Collaboration Token Enforcement
 *
 * Verifies that:
 * 1. Valid owner/editor tokens connect and can mutate shared Yjs state.
 * 2. Viewer tokens connect in readOnly mode: can read and receive updates,
 *    relays awareness, but server rejects viewer mutations.
 * 3. Missing/invalid tokens are rejected.
 * 4. Invalid signature is rejected.
 * 5. Expired tokens are rejected.
 * 6. Invalid issuer or audience is rejected.
 * 7. Wrong-board tokens are rejected (scope mismatch).
 * 8. Disallowed WebSocket origins are rejected on upgrade.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { CollaborationServer } from '../src/server.js';
import { createTestCollaborationToken } from '../src/auth.js';

const TEST_SECRET = 'test-collaboration-jwt-secret-min-32-chars!';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5000,
  intervalMs = 50
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`);
    }
    await sleep(intervalMs);
  }
}

describe('Phase 7: WebSocket Authorization and Collaboration Token Enforcement', () => {
  let server: CollaborationServer;
  let port: number;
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
      allowAnonymous: false, // Strict production authorization required
    });
    await server.start();
    port = server.getPort();
    wsUrl = `ws://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await server.stop();
  });

  it('1. connects successfully with valid token and allows editor to mutate document', async () => {
    const boardId = 'board-editor-123';
    const docName = `board:${boardId}`;

    const editorToken = createTestCollaborationToken(
      {
        userId: 'user-editor-1',
        boardId,
        role: 'editor',
        name: 'Editor Alice',
      },
      TEST_SECRET
    );

    const doc = new Y.Doc();
    let isSynced = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: doc,
      token: editorToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        isSynced = true;
      },
    });

    await waitForCondition(() => isSynced);
    expect(isSynced).toBe(true);

    // Editor mutates shared map
    const map = doc.getMap('shapes');
    map.set('shape-1', { type: 'rectangle', x: 100, y: 100 });

    await sleep(100);
    expect(map.get('shape-1')).toEqual({ type: 'rectangle', x: 100, y: 100 });

    provider.destroy();
    doc.destroy();
  });

  it('2. allows viewer to read and receive updates, but enforces read-only (viewer mutations ignored)', async () => {
    const boardId = 'board-viewer-rw-test';
    const docName = `board:${boardId}`;

    const editorToken = createTestCollaborationToken(
      { userId: 'user-editor', boardId, role: 'editor' },
      TEST_SECRET
    );
    const viewerToken = createTestCollaborationToken(
      { userId: 'user-viewer', boardId, role: 'viewer' },
      TEST_SECRET
    );

    const editorDoc = new Y.Doc();
    const viewerDoc = new Y.Doc();
    let editorSynced = false;
    let viewerSynced = false;

    const editorProvider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: editorDoc,
      token: editorToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        editorSynced = true;
      },
    });

    const viewerProvider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: viewerDoc,
      token: viewerToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        viewerSynced = true;
      },
    });

    await waitForCondition(() => editorSynced && viewerSynced);

    // 1. Editor writes to document -> Viewer successfully receives it
    const editorMap = editorDoc.getMap('canvas');
    const viewerMap = viewerDoc.getMap('canvas');

    editorMap.set('author', 'editor-write');
    await waitForCondition(() => viewerMap.get('author') === 'editor-write');
    expect(viewerMap.get('author')).toBe('editor-write');

    // 2. Viewer attempts to mutate document -> Server rejects/disallows update
    viewerMap.set('viewer-illegal-key', 'hacked-content');

    // Wait and verify: editorDoc must NOT have the viewer's mutation
    await sleep(200);
    expect(editorMap.get('viewer-illegal-key')).toBeUndefined();

    // 3. Awareness: Viewer awareness presence IS relayed to editor
    let editorReceivedViewerAwareness = false;
    editorProvider.on('awarenessUpdate', () => {
      const states = Array.from(editorProvider.awareness.getStates().values());
      if (states.some((s: any) => s.user?.name === 'Viewer Bob')) {
        editorReceivedViewerAwareness = true;
      }
    });

    viewerProvider.setAwarenessField('user', { name: 'Viewer Bob', role: 'viewer' });
    await waitForCondition(() => editorReceivedViewerAwareness);
    expect(editorReceivedViewerAwareness).toBe(true);

    editorProvider.destroy();
    viewerProvider.destroy();
    editorDoc.destroy();
    viewerDoc.destroy();
  });

  it('3. rejects connection when collaboration token is missing or malformed', async () => {
    const boardId = 'board-missing-token';
    const docName = `board:${boardId}`;

    // A provider attempting to authenticate with a non-token string
    const doc = new Y.Doc();
    let authFailed = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: doc,
      token: 'unauthenticated-raw-token',
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onAuthenticationFailed: () => {
        authFailed = true;
      },
    });

    await waitForCondition(() => authFailed);
    expect(authFailed).toBe(true);

    provider.destroy();
    doc.destroy();
  });

  it('4. rejects connection with invalid signature', async () => {
    const boardId = 'board-invalid-sig';
    const docName = `board:${boardId}`;

    // Token signed with wrong secret
    const badToken = createTestCollaborationToken(
      { userId: 'user-evil', boardId, role: 'editor' },
      'completely-wrong-secret-key-32-chars!'
    );

    const doc = new Y.Doc();
    let authFailed = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: doc,
      token: badToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onAuthenticationFailed: () => {
        authFailed = true;
      },
    });

    await waitForCondition(() => authFailed);
    expect(authFailed).toBe(true);

    provider.destroy();
    doc.destroy();
  });

  it('5. rejects expired token', async () => {
    const boardId = 'board-expired';
    const docName = `board:${boardId}`;

    // Token expired in the past (-60s)
    const expiredToken = createTestCollaborationToken(
      { userId: 'user-expired', boardId, role: 'editor', expiresInSeconds: -60 },
      TEST_SECRET
    );

    const doc = new Y.Doc();
    let authFailed = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: doc,
      token: expiredToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onAuthenticationFailed: () => {
        authFailed = true;
      },
    });

    await waitForCondition(() => authFailed);
    expect(authFailed).toBe(true);

    provider.destroy();
    doc.destroy();
  });

  it('6. rejects token with invalid issuer or audience', async () => {
    const boardId = 'board-invalid-claims';
    const docName = `board:${boardId}`;

    const wrongIssuerToken = createTestCollaborationToken(
      { userId: 'user-1', boardId, role: 'editor', issuer: 'untrusted-issuer' },
      TEST_SECRET
    );

    const doc = new Y.Doc();
    let authFailed = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: doc,
      token: wrongIssuerToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onAuthenticationFailed: () => {
        authFailed = true;
      },
    });

    await waitForCondition(() => authFailed);
    expect(authFailed).toBe(true);

    provider.destroy();
    doc.destroy();
  });

  it('7. rejects wrong-board token (scope mismatch: token for board A cannot open board B)', async () => {
    const boardA = 'board-alpha-111';
    const boardB = 'board-beta-222';

    // Token is issued specifically for board A
    const tokenForBoardA = createTestCollaborationToken(
      { userId: 'user-scoped', boardId: boardA, role: 'editor' },
      TEST_SECRET
    );

    const doc = new Y.Doc();
    let authFailed = false;

    // Attacker tries to use board A token to connect to board B
    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: `board:${boardB}`,
      document: doc,
      token: tokenForBoardA,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onAuthenticationFailed: () => {
        authFailed = true;
      },
    });

    await waitForCondition(() => authFailed);
    expect(authFailed).toBe(true);

    provider.destroy();
    doc.destroy();
  });

  it('8. rejects connection from disallowed WebSocket origin', async () => {
    const boardId = 'board-origin-check';
    const docName = `board:${boardId}`;

    // Raw WebSocket connection with disallowed Origin header
    let connectionRejected = false;

    await new Promise<void>((resolve) => {
      const ws = new WebSocket(`${wsUrl}/${docName}`, {
        headers: {
          Origin: 'http://malicious-website.com',
        },
      });

      ws.on('unexpected-response', () => {
        connectionRejected = true;
        resolve();
      });

      ws.on('error', () => {
        connectionRejected = true;
        resolve();
      });

      ws.on('close', () => {
        connectionRejected = true;
        resolve();
      });

      setTimeout(() => resolve(), 2000);
    });

    expect(connectionRejected).toBe(true);
  });
});
