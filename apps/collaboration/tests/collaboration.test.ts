/**
 * Phase 6 Integration Tests: Hocuspocus Collaboration Service Foundation
 * Verifies service health, document naming, two-client Yjs synchronization,
 * Awareness state relay, document isolation, auth hook, and graceful shutdown.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { CollaborationServer } from '../src/server.js';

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

describe('Phase 6: Hocuspocus Collaboration Server Foundation', () => {
  let server: CollaborationServer;
  let port: number;
  let wsUrl: string;
  let httpUrl: string;

  beforeAll(async () => {
    // Start collaboration server on dynamic ephemeral port (with Phase 6 test mode enabled)
    server = new CollaborationServer({
      config: { port: 0, environment: 'testing' },
      quiet: true,
      allowAnonymous: true,
    });
    await server.start();
    port = server.getPort();
    wsUrl = `ws://127.0.0.1:${port}`;
    httpUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await server.stop();
  });

  it('1. returns 200 OK for /health and /ready probes', async () => {
    const healthRes = await fetch(`${httpUrl}/health`);
    expect(healthRes.status).toBe(200);
    const healthData = await healthRes.json();
    expect(healthData.status).toBe('ok');
    expect(healthData.service).toBe('collaboration');
    expect(typeof healthData.timestamp).toBe('string');
    expect(typeof healthData.uptimeSeconds).toBe('number');

    const readyRes = await fetch(`${httpUrl}/ready`);
    expect(readyRes.status).toBe(200);
    const readyData = await readyRes.json();
    expect(readyData.status).toBe('ok');
  });

  it('2. allows connection to valid board document names (board:{boardId})', async () => {
    const doc = new Y.Doc();
    let isConnected = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:valid-uuid-12345',
      token: 'test-token',
      document: doc,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onConnect: () => {
        isConnected = true;
      },
    });

    try {
      await waitForCondition(() => isConnected, 4000);
      expect(isConnected).toBe(true);
    } finally {
      provider.destroy();
      doc.destroy();
    }
  });

  it('3. rejects connections with invalid document names not matching board:{boardId}', async () => {
    const doc = new Y.Doc();
    let rejected = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: 'invalid-doc-format',
      token: 'test-token',
      document: doc,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      maxAttempts: 1,
      onAuthenticationFailed: () => {
        rejected = true;
      },
      onClose: (data) => {
        if (data.event?.code === 4403 || data.event?.code === 4401 || data.event?.code === 4000) {
          rejected = true;
        }
      },
    });

    try {
      await waitForCondition(() => rejected, 4000);
      expect(rejected).toBe(true);
    } finally {
      provider.destroy();
      doc.destroy();
    }
  });

  it('4. rejects forbidden test tokens in default test auth hook', async () => {
    const doc = new Y.Doc();
    let rejected = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:auth-test-room',
      token: 'forbidden-token',
      document: doc,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      maxAttempts: 1,
      onAuthenticationFailed: () => {
        rejected = true;
      },
      onClose: (data) => {
        if (data.event?.code === 4403 || data.event?.code === 4401 || data.event?.code === 4000) {
          rejected = true;
        }
      },
    });

    try {
      await waitForCondition(() => rejected, 4000);
      expect(rejected).toBe(true);
    } finally {
      provider.destroy();
      doc.destroy();
    }
  });

  it('5. synchronizes Yjs document mutations between two clients in real time', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    let syncedA = false;
    let syncedB = false;

    const providerA = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:sync-test-board-1',
      token: 'test-token',
      document: docA,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedA = true;
      },
    });

    const providerB = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:sync-test-board-1',
      token: 'test-token',
      document: docB,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedB = true;
      },
    });

    try {
      // Wait for both clients to be connected and synced
      await waitForCondition(() => syncedA && syncedB, 5000);

      // Client A adds a shape and text note to the shared Y.Map
      const canvasMapA = docA.getMap('canvas-elements');
      canvasMapA.set('shape-1', {
        type: 'rectangle',
        x: 120,
        y: 240,
        width: 100,
        height: 50,
        fill: '#4f46e5',
      });
      canvasMapA.set('note-1', {
        type: 'sticky-note',
        text: 'Review Phase 6 Architecture',
      });

      // Also append to a shared Y.Array
      const layersA = docA.getArray('layer-order');
      layersA.push(['shape-1', 'note-1']);

      // Client B should receive the replicated CRDT mutations
      await waitForCondition(() => {
        const canvasMapB = docB.getMap('canvas-elements');
        return canvasMapB.has('shape-1') && canvasMapB.has('note-1');
      }, 5000);

      const canvasMapB = docB.getMap('canvas-elements');
      const shapeB = canvasMapB.get('shape-1') as Record<string, unknown>;
      expect(shapeB).toEqual({
        type: 'rectangle',
        x: 120,
        y: 240,
        width: 100,
        height: 50,
        fill: '#4f46e5',
      });

      const layersB = docB.getArray('layer-order');
      expect(layersB.toArray()).toEqual(['shape-1', 'note-1']);
    } finally {
      providerA.destroy();
      providerB.destroy();
      docA.destroy();
      docB.destroy();
    }
  });

  it('6. relays Awareness presence (cursors, user info) between two clients', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    let syncedA = false;
    let syncedB = false;

    const providerA = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:awareness-room-1',
      token: 'test-token',
      document: docA,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedA = true;
      },
    });

    const providerB = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:awareness-room-1',
      token: 'test-token',
      document: docB,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedB = true;
      },
    });

    try {
      await waitForCondition(() => syncedA && syncedB, 5000);

      // Client A emits presence awareness update (cursor position and user profile)
      providerA.awareness?.setLocalStateField('user', {
        id: 'usr_alice_123',
        name: 'Alice Designer',
        color: '#10b981',
      });
      providerA.awareness?.setLocalStateField('cursor', {
        x: 350,
        y: 520,
      });

      // Client B monitors awareness states
      await waitForCondition(() => {
        const states = providerB.awareness?.getStates();
        if (!states) return false;
        for (const state of states.values()) {
          if (state.user?.name === 'Alice Designer') {
            return state.cursor?.x === 350 && state.cursor?.y === 520;
          }
        }
        return false;
      }, 5000);

      const statesB = providerB.awareness?.getStates();
      let foundAlice = false;
      for (const state of statesB?.values() || []) {
        if (state.user?.name === 'Alice Designer') {
          foundAlice = true;
          expect(state.user.id).toBe('usr_alice_123');
          expect(state.cursor).toEqual({ x: 350, y: 520 });
        }
      }
      expect(foundAlice).toBe(true);
    } finally {
      providerA.destroy();
      providerB.destroy();
      docA.destroy();
      docB.destroy();
    }
  });

  it('7. isolates documents cleanly between different board IDs', async () => {
    const docAlpha = new Y.Doc();
    const docBeta = new Y.Doc();

    let syncedAlpha = false;
    let syncedBeta = false;

    const providerAlpha = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:isolated-board-alpha',
      token: 'test-token',
      document: docAlpha,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedAlpha = true;
      },
    });

    const providerBeta = new HocuspocusProvider({
      url: wsUrl,
      name: 'board:isolated-board-beta',
      token: 'test-token',
      document: docBeta,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        syncedBeta = true;
      },
    });

    try {
      await waitForCondition(() => syncedAlpha && syncedBeta, 5000);

      // Modify document Alpha
      docAlpha.getMap('confidential').set('secret-key', 'alpha-secret-data');

      // Wait a moment for network round-trip
      await sleep(300);

      // Ensure Beta does not see Alpha's data
      const betaMap = docBeta.getMap('confidential');
      expect(betaMap.has('secret-key')).toBe(false);
      expect(betaMap.size).toBe(0);
    } finally {
      providerAlpha.destroy();
      providerBeta.destroy();
      docAlpha.destroy();
      docBeta.destroy();
    }
  });

  it('8. cleanly shuts down server and closes connections', async () => {
    const standaloneServer = new CollaborationServer({
      config: { port: 0, environment: 'testing' },
      quiet: true,
    });
    await standaloneServer.start();
    const sPort = standaloneServer.getPort();
    expect(standaloneServer.isListening()).toBe(true);

    const doc = new Y.Doc();
    let isConnected = false;

    const provider = new HocuspocusProvider({
      url: `ws://127.0.0.1:${sPort}`,
      name: 'board:shutdown-test-room',
      token: 'test-token',
      document: doc,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onConnect: () => {
        isConnected = true;
      },
    });

    try {
      await waitForCondition(() => isConnected, 4000);
      expect(isConnected).toBe(true);

      // Stop server
      await standaloneServer.stop();
      expect(standaloneServer.isListening()).toBe(false);

      // Probing health should now fail (connection refused)
      await expect(fetch(`http://127.0.0.1:${sPort}/health`)).rejects.toThrow();
    } finally {
      provider.destroy();
      doc.destroy();
      await standaloneServer.stop();
    }
  });
});
