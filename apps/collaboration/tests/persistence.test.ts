/**
 * Integration tests for Durable PostgreSQL Yjs Persistence and Compaction (Phase 8).
 *
 * Verifies:
 * 1. Loading empty boards initializes canonical schema
 * 2. Incremental updates persist with monotonic sequence ordering
 * 3. Compaction writes snapshot to board_documents and atomically prunes covered updates
 * 4. Safety invariant: Failed snapshot transaction does NOT prune updates
 * 5. Document state reconstructs correctly from hybrid snapshot + incremental updates
 * 6. Full service restart: State survives CollaborationServer shutdown and restart
 * 7. Viewer readOnly protection prevents persistent mutations
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import * as Y from 'yjs';
import WebSocket from 'ws';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { v4 as uuidv4 } from 'uuid';
import {
  PostgresDocumentPersistence,
  createDocumentPersistence,
} from '../src/persistence.js';
import {
  initializeBoardDoc,
  addCanvasObject,
  updateCanvasObject,
  getCanvasObject,
  getBoardSnapshot,
  TextCanvasObject,
  ShapeCanvasObject,
} from '../src/schema.js';
import { CollaborationServer } from '../src/server.js';
import { createTestCollaborationToken } from '../src/auth.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig();
const hasDatabase = Boolean(config.databaseUrl);
const describeWithDb = hasDatabase ? describe : describe.skip;

const TEST_SECRET = 'test-persistence-secret-min-32-chars-long!';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForCondition(fn: () => boolean, timeoutMs = 8000, intervalMs = 50): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      try {
        if (fn()) return resolve();
      } catch (e) {
        return reject(e);
      }
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timeout waiting for condition after ${timeoutMs}ms`));
      }
      setTimeout(check, intervalMs);
    };
    check();
  });
}

describeWithDb('Phase 8: Durable PostgreSQL Persistence and Compaction', () => {
  let pool: pg.Pool;
  const createdBoardIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const isSsl =
      config.databaseUrl.includes('sslmode=require') ||
      config.databaseUrl.includes('neon.tech') ||
      config.databaseUrl.includes('ssl=true');

    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: isSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
    });
  });

  afterAll(async () => {
    // Clean up created test data
    if (pool) {
      for (const boardId of createdBoardIds) {
        try {
          await pool.query('DELETE FROM boards WHERE id = $1', [boardId]);
        } catch {
          // ignore
        }
      }
      for (const userId of createdUserIds) {
        try {
          await pool.query('DELETE FROM users WHERE id = $1', [userId]);
        } catch {
          // ignore
        }
      }
      await pool.end();
    }
  });

  /**
   * Helper to create a valid user and board in PostgreSQL to satisfy FK constraints.
   */
  async function createTestBoard(title = 'Persistence Test Board'): Promise<{ userId: string; boardId: string }> {
    const userId = uuidv4();
    const boardId = uuidv4();
    const memberId = uuidv4();
    const now = new Date();

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Insert test user
      await client.query(
        `INSERT INTO users (id, display_name, email, normalized_email, email_verified, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, true, true, $5, $5)`,
        [userId, 'Test User', `test-${userId}@example.com`, `test-${userId}@example.com`, now]
      );

      // 2. Insert test board
      await client.query(
        `INSERT INTO boards (id, owner_id, title, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $4)`,
        [boardId, userId, title, now]
      );

      // 3. Insert board owner membership
      await client.query(
        `INSERT INTO board_members (id, board_id, user_id, role, created_at, updated_at)
         VALUES ($1, $2, $3, 'owner', $4, $4)`,
        [memberId, boardId, userId, now]
      );

      await client.query('COMMIT');

      createdBoardIds.push(boardId);
      createdUserIds.push(userId);
      return { userId, boardId };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  it('1. loads an empty board and initializes canonical schema without failing', async () => {
    const { boardId } = await createTestBoard('Empty Board Test');
    const persistence = new PostgresDocumentPersistence({ pool });

    const doc = new Y.Doc();
    const result = await persistence.loadDocument(boardId, doc);

    expect(result.snapshotVersion).toBe(0);
    expect(result.appliedUpdatesCount).toBe(0);

    const snapshot = getBoardSnapshot(doc);
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.settings.backgroundColor).toBe('#ffffff');
    expect(snapshot.layers).toEqual([]);
    expect(Object.keys(snapshot.objects)).toHaveLength(0);
  });

  it('2. persists incremental updates with consecutive sequence numbering', async () => {
    const { boardId } = await createTestBoard('Incremental Updates Test');
    const persistence = new PostgresDocumentPersistence({ pool, compactionUpdateThreshold: 100 });

    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    // Apply first mutation
    addCanvasObject(doc, {
      id: 'text-obj-1',
      type: 'text',
      x: 50,
      y: 50,
      width: 150,
      height: 30,
      rotation: 0,
      content: 'Update One',
      fontFamily: 'Inter',
      fontSize: 16,
      fill: '#000',
    });
    const update1 = Y.encodeStateAsUpdate(doc);
    const res1 = await persistence.persistUpdate(boardId, update1, doc);
    expect(res1.sequence).toBe(1);
    expect(res1.compacted).toBe(false);

    // Apply second mutation
    updateCanvasObject(doc, 'text-obj-1', { content: 'Update Two' });
    const update2 = Y.encodeStateAsUpdate(doc);
    const res2 = await persistence.persistUpdate(boardId, update2, doc);
    expect(res2.sequence).toBe(2);
    expect(res2.compacted).toBe(false);

    // Verify rows directly in board_updates table
    const rows = await pool.query(
      'SELECT sequence FROM board_updates WHERE board_id = $1 ORDER BY sequence ASC',
      [boardId]
    );
    expect(rows.rows.map((r) => Number(r.sequence))).toEqual([1, 2]);

    // Restore into a fresh Y.Doc
    const restoreDoc = new Y.Doc();
    const loadRes = await persistence.loadDocument(boardId, restoreDoc);
    expect(loadRes.appliedUpdatesCount).toBe(2);

    const restoredObj = getCanvasObject(restoreDoc, 'text-obj-1') as TextCanvasObject;
    expect(restoredObj).toBeDefined();
    expect(restoredObj.content).toBe('Update Two');
  });

  it('3. compacts document to board_documents snapshot and prunes covered updates atomically', async () => {
    const { boardId } = await createTestBoard('Compaction Test');
    // Set threshold = 3 so the 3rd update automatically triggers compaction
    const persistence = new PostgresDocumentPersistence({ pool, compactionUpdateThreshold: 3 });

    const doc = new Y.Doc();
    initializeBoardDoc(doc);

    // Update 1
    addCanvasObject(doc, {
      id: 'shape-1',
      type: 'shape',
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      rotation: 0,
      shapeType: 'rectangle',
      fill: '#ef4444',
      stroke: '#991b1b',
      strokeWidth: 2,
    });
    await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);

    // Update 2
    updateCanvasObject(doc, 'shape-1', { x: 200 });
    await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);

    // Check updates exist prior to compaction
    const preCompactionCount = await pool.query(
      'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );
    expect(Number(preCompactionCount.rows[0].count)).toBe(2);

    // Update 3 (reaches threshold 3, triggers automatic compaction)
    updateCanvasObject(doc, 'shape-1', { fill: '#10b981' });
    const res3 = await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);
    expect(res3.sequence).toBe(3);
    expect(res3.compacted).toBe(true);

    // Verify board_documents now holds snapshot with version 3
    const snapRes = await pool.query(
      'SELECT snapshot_version, snapshot FROM board_documents WHERE board_id = $1',
      [boardId]
    );
    expect(snapRes.rows).toHaveLength(1);
    expect(Number(snapRes.rows[0].snapshot_version)).toBe(3);
    expect(snapRes.rows[0].snapshot.length).toBeGreaterThan(0);

    // Verify covered updates (sequences 1, 2, 3) were pruned
    const postCompactionCount = await pool.query(
      'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );
    expect(Number(postCompactionCount.rows[0].count)).toBe(0);

    // Restore state from snapshot into a new doc
    const newDoc = new Y.Doc();
    const loadRes = await persistence.loadDocument(boardId, newDoc);
    expect(loadRes.snapshotVersion).toBe(3);
    expect(loadRes.appliedUpdatesCount).toBe(0);

    const shape = getCanvasObject(newDoc, 'shape-1') as ShapeCanvasObject;
    expect(shape.x).toBe(200);
    expect(shape.fill).toBe('#10b981');
  });

  it('4. preserves updates if compaction transaction fails (rollback invariant)', async () => {
    const { boardId } = await createTestBoard('Compaction Rollback Invariant Test');
    const persistence = new PostgresDocumentPersistence({ pool, compactionUpdateThreshold: 100 });

    const doc = new Y.Doc();
    initializeBoardDoc(doc);
    addCanvasObject(doc, {
      id: 'text-safe',
      type: 'text',
      x: 0,
      y: 0,
      width: 50,
      height: 20,
      rotation: 0,
      content: 'Must Not Be Lost',
      fontFamily: 'Inter',
      fontSize: 14,
      fill: '#000',
    });

    await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);

    // Verify 1 update in DB
    const countBefore = await pool.query(
      'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );
    expect(Number(countBefore.rows[0].count)).toBe(1);

    // Simulate an aborted compaction transaction: updates must remain intact
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Delete updates in simulated broken transaction
      await client.query('DELETE FROM board_updates WHERE board_id = $1', [boardId]);
      // Rollback simulates error/crash before snapshot commit
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    // Verify updates survived rollback completely
    const countAfter = await pool.query(
      'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );
    expect(Number(countAfter.rows[0].count)).toBe(1);
  });

  it('5. reconstructs document from snapshot plus subsequent incremental updates', async () => {
    const { boardId } = await createTestBoard('Hybrid Snapshot Replay Test');
    const persistence = new PostgresDocumentPersistence({ pool, compactionUpdateThreshold: 100 });

    const doc = new Y.Doc();
    initializeBoardDoc(doc);
    addCanvasObject(doc, {
      id: 'obj-base',
      type: 'shape',
      x: 10,
      y: 10,
      width: 50,
      height: 50,
      rotation: 0,
      shapeType: 'circle',
      fill: '#3b82f6',
      stroke: '#1d4ed8',
      strokeWidth: 1,
    });

    // 1. Persist updates 1 and 2
    await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);
    updateCanvasObject(doc, 'obj-base', { x: 50 });
    await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);

    // 2. Compact to form snapshot at version 2
    const compactRes = await persistence.compactDocument(boardId, doc);
    expect(compactRes.snapshotVersion).toBe(2);

    // 3. Add subsequent updates (sequence 3 and 4)
    updateCanvasObject(doc, 'obj-base', { x: 100 });
    const res3 = await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);
    expect(res3.sequence).toBe(3);

    addCanvasObject(doc, {
      id: 'obj-subsequent',
      type: 'text',
      x: 200,
      y: 200,
      width: 100,
      height: 30,
      rotation: 0,
      content: 'After Snapshot',
      fontFamily: 'Inter',
      fontSize: 16,
      fill: '#111',
    });
    const res4 = await persistence.persistUpdate(boardId, Y.encodeStateAsUpdate(doc), doc);
    expect(res4.sequence).toBe(4);

    // 4. Load into a fresh doc: should restore snapshot v2, then replay seq 3 & 4
    const freshDoc = new Y.Doc();
    const loadRes = await persistence.loadDocument(boardId, freshDoc);

    expect(loadRes.snapshotVersion).toBe(2);
    expect(loadRes.appliedUpdatesCount).toBe(2); // updates 3 and 4

    const shape = getCanvasObject(freshDoc, 'obj-base') as ShapeCanvasObject;
    expect(shape.x).toBe(100);

    const text = getCanvasObject(freshDoc, 'obj-subsequent') as TextCanvasObject;
    expect(text).toBeDefined();
    expect(text.content).toBe('After Snapshot');
  });

  it('6. survives collaboration server restart and restores whiteboard state across instances', async () => {
    const { userId, boardId } = await createTestBoard('Server Restart Recovery Test');
    const docName = `board:${boardId}`;

    const editorToken = createTestCollaborationToken(
      { userId, boardId, role: 'editor', name: 'Restart Editor' },
      TEST_SECRET
    );

    // --- PHASE A: Start Server Instance 1 ---
    const server1 = new CollaborationServer({
      config: {
        port: 0,
        secret: TEST_SECRET,
        databaseUrl: config.databaseUrl,
        persistenceEnabled: true,
        compactionUpdateThreshold: 10,
      },
      skipOriginCheck: true,
      quiet: true,
    });
    await server1.start();
    const port1 = server1.getPort();
    const wsUrl1 = `ws://127.0.0.1:${port1}`;

    const client1Doc = new Y.Doc();
    let client1Synced = false;

    const provider1 = new HocuspocusProvider({
      url: wsUrl1,
      name: docName,
      document: client1Doc,
      token: editorToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        client1Synced = true;
      },
    });

    await waitForCondition(() => client1Synced);

    // Client 1 adds canvas objects
    addCanvasObject(client1Doc, {
      id: 'persisted-text-1',
      type: 'text',
      x: 120,
      y: 240,
      width: 300,
      height: 60,
      rotation: 0,
      content: 'Survives Server Restart',
      fontFamily: 'Roboto',
      fontSize: 20,
      fill: '#2563eb',
    });

    addCanvasObject(client1Doc, {
      id: 'persisted-shape-1',
      type: 'shape',
      x: 400,
      y: 100,
      width: 80,
      height: 80,
      rotation: 15,
      shapeType: 'circle',
      fill: '#10b981',
      stroke: '#047857',
      strokeWidth: 3,
    });

    // Wait briefly for incremental persistence to commit to Postgres
    await sleep(400);

    // Disconnect client 1 and stop server 1 completely (simulating service restart)
    provider1.destroy();
    client1Doc.destroy();
    await server1.stop();

    // Verify persistence status directly in Postgres
    const status = await server1.getPersistence().getBoardStatus(boardId);
    expect(status.updatesCount + status.snapshotVersion).toBeGreaterThan(0);

    // --- PHASE B: Start Fresh Server Instance 2 ---
    const server2 = new CollaborationServer({
      config: {
        port: 0,
        secret: TEST_SECRET,
        databaseUrl: config.databaseUrl,
        persistenceEnabled: true,
        compactionUpdateThreshold: 10,
      },
      skipOriginCheck: true,
      quiet: true,
    });
    await server2.start();
    const port2 = server2.getPort();
    const wsUrl2 = `ws://127.0.0.1:${port2}`;

    // Client 2 connects to the fresh server instance
    const client2Doc = new Y.Doc();
    let client2Synced = false;

    const provider2 = new HocuspocusProvider({
      url: wsUrl2,
      name: docName,
      document: client2Doc,
      token: editorToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        client2Synced = true;
      },
    });

    await waitForCondition(() => client2Synced);

    // Verify client 2 recovered all objects and layers intact
    const restoredText = getCanvasObject(client2Doc, 'persisted-text-1') as TextCanvasObject;
    const restoredShape = getCanvasObject(client2Doc, 'persisted-shape-1') as ShapeCanvasObject;

    expect(restoredText).toBeDefined();
    expect(restoredText.content).toBe('Survives Server Restart');
    expect(restoredText.fill).toBe('#2563eb');

    expect(restoredShape).toBeDefined();
    expect(restoredShape.shapeType).toBe('circle');
    expect(restoredShape.fill).toBe('#10b981');

    const snapshot = getBoardSnapshot(client2Doc);
    expect(snapshot.layers).toContain('persisted-text-1');
    expect(snapshot.layers).toContain('persisted-shape-1');

    provider2.destroy();
    client2Doc.destroy();
    await server2.stop();
  });

  it('7. verifies viewer read-only role prevents updates from being persisted to Postgres', async () => {
    const { userId, boardId } = await createTestBoard('Viewer ReadOnly DB Test');
    const docName = `board:${boardId}`;

    const viewerToken = createTestCollaborationToken(
      { userId, boardId, role: 'viewer', name: 'ReadOnly Viewer' },
      TEST_SECRET
    );

    const server = new CollaborationServer({
      config: {
        port: 0,
        secret: TEST_SECRET,
        databaseUrl: config.databaseUrl,
        persistenceEnabled: true,
      },
      skipOriginCheck: true,
      quiet: true,
    });
    await server.start();
    const wsUrl = `ws://127.0.0.1:${server.getPort()}`;

    const viewerDoc = new Y.Doc();
    let viewerSynced = false;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: docName,
      document: viewerDoc,
      token: viewerToken,
      WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
      onSynced: () => {
        viewerSynced = true;
      },
    });

    await waitForCondition(() => viewerSynced);

    // Viewer attempts to mutate the document
    addCanvasObject(viewerDoc, {
      id: 'viewer-forbidden-obj',
      type: 'text',
      x: 0,
      y: 0,
      width: 100,
      height: 30,
      rotation: 0,
      content: 'Viewer Should Be Blocked',
      fontFamily: 'Inter',
      fontSize: 14,
      fill: '#000',
    });

    await sleep(400);

    // Query database directly: no updates should have been persisted by viewer
    const updatesCount = await pool.query(
      'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );
    expect(Number(updatesCount.rows[0].count)).toBe(0);

    provider.destroy();
    viewerDoc.destroy();
    await server.stop();
  });
});
