/**
 * Standalone Hocuspocus collaboration server foundation (Phase 6).
 */

import { Server as HocuspocusServer, Hocuspocus } from '@hocuspocus/server';
import { CollaborationConfig, loadConfig } from './config.js';
import { StructuredLogger } from './logger.js';

export const DOCUMENT_NAME_REGEX = /^board:[a-zA-Z0-9_-]+$/;

export function isValidDocumentName(documentName: string): boolean {
  return DOCUMENT_NAME_REGEX.test(documentName);
}

export type AuthHook = (
  token: string | undefined,
  documentName: string
) => Promise<{ user?: Record<string, unknown> } | boolean> | { user?: Record<string, unknown> } | boolean;

export interface CollaborationServerOptions {
  config?: Partial<CollaborationConfig>;
  logger?: StructuredLogger;
  authHook?: AuthHook;
  quiet?: boolean;
}

export class CollaborationServer {
  private config: CollaborationConfig;
  private logger: StructuredLogger;
  private hocuspocus: Hocuspocus;
  private isRunning = false;

  constructor(options: CollaborationServerOptions = {}) {
    this.config = loadConfig(options.config);
    this.logger = options.logger || new StructuredLogger(this.config.logLevel);

    const authHook = options.authHook;

    this.hocuspocus = HocuspocusServer.configure({
      port: this.config.port,
      address: this.config.host,
      quiet: options.quiet ?? (this.config.environment === 'testing' || process.env.NODE_ENV === 'test'),

      // HTTP endpoints (e.g. /health and /ready probes)
      async onRequest({ request, response }) {
        if (request.url === '/health' || request.url === '/ready') {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              status: 'ok',
              service: 'collaboration',
              timestamp: new Date().toISOString(),
              uptimeSeconds: Math.floor(process.uptime()),
            })
          );
          // Hocuspocus Convention: throw undefined to signal request is handled
          throw undefined;
        }
      },

      // Validate document naming convention: board:{boardId}
      async onConnect(data) {
        if (!isValidDocumentName(data.documentName)) {
          throw new Error(
            `Invalid document name '${data.documentName}'. Expected format 'board:{boardId}'.`
          );
        }
      },

      // Test-only authentication hook (Phase 6). Production JWT auth belongs to Phase 7.
      async onAuthenticate(data) {
        // Enforce document name validation at authentication boundary as well
        if (!isValidDocumentName(data.documentName)) {
          throw new Error(
            `Invalid document name '${data.documentName}'. Expected format 'board:{boardId}'.`
          );
        }

        if (authHook) {
          const result = await authHook(data.token, data.documentName);
          if (result === false) {
            throw new Error('Unauthorized');
          }
          if (typeof result === 'object' && result !== null) {
            return result;
          }
          return { user: { id: 'authenticated-user' } };
        }

        // Default test-only auth: reject known forbidden test tokens
        if (data.token === 'forbidden-token' || data.token === 'invalid-token') {
          throw new Error('Forbidden token in test auth hook');
        }

        if (data.token) {
          return { user: { id: 'test-user', token: data.token } };
        }

        // Permissive anonymous guest for initial Phase 6 connection proof
        return { user: { id: 'anonymous-collaborator' } };
      },

      async onLoadDocument(data) {
        // Log document creation / load into memory
        return data.document;
      },

      async afterLoadDocument(data) {
        // Document is ready in memory
      },

      async onChange(data) {
        // Change event broadcasted
      },

      async onDisconnect(data) {
        // Connection terminated
      },

      async onDestroy() {
        // Server destroyed
      },
    });
  }

  async start(): Promise<void> {
    if (this.isRunning) return;
    await this.hocuspocus.listen();
    this.isRunning = true;
    this.logger.info('collaboration_server_started', {
      host: this.config.host,
      port: this.getPort(),
      environment: this.config.environment,
    });
  }

  async stop(): Promise<void> {
    if (!this.isRunning) return;
    await this.hocuspocus.destroy();
    this.isRunning = false;
    this.logger.info('collaboration_server_stopped');
  }

  getPort(): number {
    const serverObj = (this.hocuspocus as unknown as { server?: { httpServer?: { address?: () => unknown } } }).server;
    const addr = serverObj?.httpServer?.address?.();
    if (addr && typeof addr === 'object' && 'port' in addr) {
      return (addr as { port: number }).port;
    }
    return this.config.port;
  }

  getDocumentsCount(): number {
    return this.hocuspocus.getDocumentsCount();
  }

  getConnectionsCount(): number {
    return this.hocuspocus.getConnectionsCount();
  }

  getHocuspocus(): Hocuspocus {
    return this.hocuspocus;
  }

  isListening(): boolean {
    return this.isRunning;
  }
}
