/**
 * Durable PostgreSQL Yjs Document Persistence and Compaction Engine (Phase 8).
 *
 * Implements:
 * - Load: Replay snapshot from 'board_documents', then ordered incremental updates from 'board_updates'
 * - Incremental write: Monotonically increasing sequence updates into 'board_updates'
 * - Compaction: Atomically write full document snapshot to 'board_documents' and prune covered updates
 * - Serialization: Per-board promise queues ensuring strict order without races
 */

import pg from 'pg';
import * as Y from 'yjs';
import { CollaborationConfig } from './config.js';
import { StructuredLogger } from './logger.js';
import { initializeBoardDoc } from './schema.js';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

export interface LoadDocumentResult {
  snapshotVersion: number;
  appliedUpdatesCount: number;
}

export interface PersistUpdateResult {
  sequence: number;
  compacted: boolean;
}

export interface CompactDocumentResult {
  snapshotVersion: number;
  prunedCount: number;
}

export interface BoardPersistenceStatus {
  snapshotVersion: number;
  updatesCount: number;
  updatedAt?: Date;
}

export interface DocumentPersistence {
  loadDocument(boardId: string, doc: Y.Doc): Promise<LoadDocumentResult>;
  persistUpdate(boardId: string, update: Uint8Array, doc?: Y.Doc): Promise<PersistUpdateResult>;
  compactDocument(boardId: string, doc: Y.Doc): Promise<CompactDocumentResult>;
  getBoardStatus(boardId: string): Promise<BoardPersistenceStatus>;
  close(): Promise<void>;
}

export class NoopDocumentPersistence implements DocumentPersistence {
  async loadDocument(_boardId: string, doc: Y.Doc): Promise<LoadDocumentResult> {
    initializeBoardDoc(doc, undefined, 'persistence');
    return { snapshotVersion: 0, appliedUpdatesCount: 0 };
  }

  async persistUpdate(_boardId: string, _update: Uint8Array, _doc?: Y.Doc): Promise<PersistUpdateResult> {
    return { sequence: 0, compacted: false };
  }

  async compactDocument(_boardId: string, _doc: Y.Doc): Promise<CompactDocumentResult> {
    return { snapshotVersion: 0, prunedCount: 0 };
  }

  async getBoardStatus(_boardId: string): Promise<BoardPersistenceStatus> {
    return { snapshotVersion: 0, updatesCount: 0 };
  }

  async close(): Promise<void> {}
}

export class PostgresDocumentPersistence implements DocumentPersistence {
  private pool: pg.Pool;
  private logger?: StructuredLogger;
  private compactionUpdateThreshold: number;
  private boardQueues = new Map<string, Promise<unknown>>();
  private uncompactedUpdatesCount = new Map<string, number>();

  constructor(options: {
    pool?: pg.Pool;
    databaseUrl?: string;
    logger?: StructuredLogger;
    compactionUpdateThreshold?: number;
  }) {
    this.logger = options.logger;
    this.compactionUpdateThreshold = options.compactionUpdateThreshold ?? 50;

    if (options.pool) {
      this.pool = options.pool;
    } else if (options.databaseUrl) {
      const isSsl =
        options.databaseUrl.includes('sslmode=require') ||
        options.databaseUrl.includes('neon.tech') ||
        options.databaseUrl.includes('ssl=true');

      this.pool = new pg.Pool({
        connectionString: options.databaseUrl,
        ssl: isSsl ? { rejectUnauthorized: false } : undefined,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
    } else {
      throw new Error('PostgresDocumentPersistence requires either pool or databaseUrl');
    }
  }

  /**
   * Serializes async operations for a given boardId to avoid race conditions.
   */
  private async serializeBoard<T>(boardId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.boardQueues.get(boardId) || Promise.resolve();
    const current = previous
      .catch(() => {})
      .then(async () => {
        return await task();
      });

    this.boardQueues.set(boardId, current);

    try {
      return (await current) as T;
    } finally {
      if (this.boardQueues.get(boardId) === current) {
        this.boardQueues.delete(boardId);
      }
    }
  }

  /**
   * Loads the current document state from PostgreSQL into the provided Y.Doc.
   * Restores snapshot, then applies any incremental updates with sequence > snapshot_version.
   */
  async loadDocument(boardId: string, doc: Y.Doc): Promise<LoadDocumentResult> {
    if (!isValidUuid(boardId)) {
      initializeBoardDoc(doc, undefined, 'persistence');
      return { snapshotVersion: 0, appliedUpdatesCount: 0 };
    }

    return this.serializeBoard(boardId, async () => {
      const client = await this.pool.connect();
      try {
        // 1. Fetch latest snapshot if one exists
        const docRes = await client.query(
          'SELECT snapshot, snapshot_state_vector, snapshot_version FROM board_documents WHERE board_id = $1',
          [boardId]
        );

        let snapshotVersion = 0;
        let hasSnapshot = false;
        if (docRes.rows.length > 0) {
          const row = docRes.rows[0];
          snapshotVersion = Number(row.snapshot_version);
          if (row.snapshot && row.snapshot.length > 0) {
            Y.applyUpdate(doc, new Uint8Array(row.snapshot), 'persistence');
            hasSnapshot = true;
          }
        }

        // 2. Fetch incremental updates following the snapshot version
        const updatesRes = await client.query(
          'SELECT sequence, update FROM board_updates WHERE board_id = $1 AND sequence > $2 ORDER BY sequence ASC',
          [boardId, snapshotVersion]
        );

        for (const row of updatesRes.rows) {
          if (row.update && row.update.length > 0) {
            Y.applyUpdate(doc, new Uint8Array(row.update), 'persistence');
          }
        }

        const appliedUpdatesCount = updatesRes.rows.length;
        this.uncompactedUpdatesCount.set(boardId, appliedUpdatesCount);

        // If newly created and entirely empty, initialize standard schema
        if (!hasSnapshot && appliedUpdatesCount === 0) {
          initializeBoardDoc(doc, undefined, 'persistence');
        }

        this.logger?.info('persistence_document_loaded', {
          boardId,
          snapshotVersion,
          appliedUpdatesCount,
        });

        return { snapshotVersion, appliedUpdatesCount };
      } catch (err) {
        this.logger?.error('persistence_document_load_failed', {
          boardId,
          error: String(err),
        });
        throw err;
      } finally {
        client.release();
      }
    });
  }

  /**
   * Appends an incremental update to 'board_updates' with consecutive sequence numbering.
   * If uncompacted updates reach threshold, triggers compaction.
   */
  async persistUpdate(
    boardId: string,
    update: Uint8Array,
    doc?: Y.Doc
  ): Promise<PersistUpdateResult> {
    if (!isValidUuid(boardId)) {
      return { sequence: 0, compacted: false };
    }

    return this.serializeBoard(boardId, async () => {
      const client = await this.pool.connect();
      try {
        // Insert incremental update with monotonic sequence
        const insertQuery = `
          INSERT INTO board_updates (board_id, sequence, update, created_at)
          VALUES (
            $1,
            COALESCE(
              (SELECT MAX(sequence) FROM board_updates WHERE board_id = $1),
              (SELECT snapshot_version FROM board_documents WHERE board_id = $1),
              0
            ) + 1,
            $2,
            NOW()
          )
          RETURNING sequence;
        `;

        const res = await client.query(insertQuery, [boardId, Buffer.from(update)]);
        const sequence = Number(res.rows[0].sequence);

        const currentCount = (this.uncompactedUpdatesCount.get(boardId) || 0) + 1;
        this.uncompactedUpdatesCount.set(boardId, currentCount);

        let compacted = false;
        if (doc && currentCount >= this.compactionUpdateThreshold) {
          await this.compactDocumentInternal(client, boardId, doc);
          compacted = true;
        }

        return { sequence, compacted };
      } catch (err) {
        this.logger?.error('persistence_update_failed', {
          boardId,
          error: String(err),
        });
        throw err;
      } finally {
        client.release();
      }
    });
  }

  /**
   * Atomically snapshots the Y.Doc and prunes covered updates in a single transaction.
   */
  async compactDocument(boardId: string, doc: Y.Doc): Promise<CompactDocumentResult> {
    if (!isValidUuid(boardId)) {
      return { snapshotVersion: 0, prunedCount: 0 };
    }

    return this.serializeBoard(boardId, async () => {
      const client = await this.pool.connect();
      try {
        return await this.compactDocumentInternal(client, boardId, doc);
      } finally {
        client.release();
      }
    });
  }

  private async compactDocumentInternal(
    client: pg.PoolClient,
    boardId: string,
    doc: Y.Doc
  ): Promise<CompactDocumentResult> {
    // 1. Identify the maximum sequence to cover
    const maxSeqRes = await client.query(
      'SELECT MAX(sequence) as max_seq, COUNT(*) as count FROM board_updates WHERE board_id = $1',
      [boardId]
    );

    const maxSeq = maxSeqRes.rows[0]?.max_seq != null ? Number(maxSeqRes.rows[0].max_seq) : null;
    const count = Number(maxSeqRes.rows[0]?.count || 0);

    if (maxSeq === null || count === 0) {
      // No uncompacted updates exist in board_updates
      const snapRes = await client.query(
        'SELECT snapshot_version FROM board_documents WHERE board_id = $1',
        [boardId]
      );
      const currentVersion = snapRes.rows[0] ? Number(snapRes.rows[0].snapshot_version) : 0;
      return { snapshotVersion: currentVersion, prunedCount: 0 };
    }

    const snapshot = Buffer.from(Y.encodeStateAsUpdate(doc));
    const stateVector = Buffer.from(Y.encodeStateVector(doc));
    const targetSequence = maxSeq;

    // 2. Perform atomic transaction: write snapshot, then delete covered updates
    await client.query('BEGIN');
    try {
      await client.query(
        `
        INSERT INTO board_documents (board_id, snapshot, snapshot_state_vector, snapshot_version, updated_at)
        VALUES ($1, $2, $3, $4, NOW())
        ON CONFLICT (board_id) DO UPDATE SET
          snapshot = EXCLUDED.snapshot,
          snapshot_state_vector = EXCLUDED.snapshot_state_vector,
          snapshot_version = EXCLUDED.snapshot_version,
          updated_at = EXCLUDED.updated_at
        `,
        [boardId, snapshot, stateVector, targetSequence]
      );

      const pruneRes = await client.query(
        'DELETE FROM board_updates WHERE board_id = $1 AND sequence <= $2',
        [boardId, targetSequence]
      );
      const prunedCount = pruneRes.rowCount || 0;

      await client.query('COMMIT');

      this.uncompactedUpdatesCount.set(boardId, 0);
      this.logger?.info('persistence_compaction_succeeded', {
        boardId,
        targetSequence,
        prunedCount,
      });

      return { snapshotVersion: targetSequence, prunedCount };
    } catch (err) {
      await client.query('ROLLBACK');
      this.logger?.error('persistence_compaction_failed', {
        boardId,
        targetSequence,
        error: String(err),
      });
      throw err;
    }
  }

  /**
   * Retrieves persistence status (snapshot version, update count) for a board.
   */
  async getBoardStatus(boardId: string): Promise<BoardPersistenceStatus> {
    if (!isValidUuid(boardId)) {
      return { snapshotVersion: 0, updatesCount: 0 };
    }

    const client = await this.pool.connect();
    try {
      const snapRes = await client.query(
        'SELECT snapshot_version, updated_at FROM board_documents WHERE board_id = $1',
        [boardId]
      );
      const updatesRes = await client.query(
        'SELECT COUNT(*) as count FROM board_updates WHERE board_id = $1',
        [boardId]
      );

      const snapshotVersion = snapRes.rows[0] ? Number(snapRes.rows[0].snapshot_version) : 0;
      const updatedAt = snapRes.rows[0]?.updated_at ? new Date(snapRes.rows[0].updated_at) : undefined;
      const updatesCount = updatesRes.rows[0] ? Number(updatesRes.rows[0].count) : 0;

      return {
        snapshotVersion,
        updatesCount,
        updatedAt,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Closes the PostgreSQL connection pool.
   */
  async close(): Promise<void> {
    await this.pool.end();
  }
}

/**
 * Creates the appropriate DocumentPersistence implementation according to configuration.
 */
export function createDocumentPersistence(
  config: CollaborationConfig,
  logger?: StructuredLogger
): DocumentPersistence {
  if (!config.persistenceEnabled || !config.databaseUrl) {
    return new NoopDocumentPersistence();
  }

  return new PostgresDocumentPersistence({
    databaseUrl: config.databaseUrl,
    logger,
    compactionUpdateThreshold: config.compactionUpdateThreshold,
  });
}
