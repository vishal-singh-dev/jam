/**
 * Configuration management for the Hocuspocus collaboration server (Phase 6 / Phase 7).
 */

import dotenv from 'dotenv';
import path from 'path';

// Load .env from monorepo root or current directory
if (typeof __dirname !== 'undefined') {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
}
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export interface CollaborationConfig {
  host: string;
  port: number;
  secret: string;
  environment: string;
  logLevel: string;
  tokenIssuer: string;
  tokenAudience: string;
  allowedOrigins: string[];
  databaseUrl: string;
  persistenceEnabled: boolean;
  compactionUpdateThreshold: number;
  compactionDebounceMs: number;
}

function parseOrigins(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) {
    return ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000'];
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
      }
    } catch {
      // Fall through to comma split
    }
  }
  return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
}

export function loadConfig(overrides: Partial<CollaborationConfig> = {}): CollaborationConfig {
  return {
    host: overrides.host || process.env.COLLABORATION_HOST || '0.0.0.0',
    port: overrides.port !== undefined
      ? overrides.port
      : parseInt(process.env.COLLABORATION_PORT || '1234', 10),
    secret: overrides.secret || process.env.COLLABORATION_SECRET || 'dev-collaboration-jwt-secret-min-32-chars-length!',
    environment: overrides.environment || process.env.ENVIRONMENT || 'development',
    logLevel: overrides.logLevel || process.env.LOG_LEVEL || 'INFO',
    tokenIssuer: overrides.tokenIssuer || process.env.COLLABORATION_TOKEN_ISSUER || 'whiteboard-api',
    tokenAudience: overrides.tokenAudience || process.env.COLLABORATION_TOKEN_AUDIENCE || 'whiteboard-collaboration',
    allowedOrigins: overrides.allowedOrigins || parseOrigins(process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGINS),
    databaseUrl: overrides.databaseUrl !== undefined
      ? overrides.databaseUrl
      : (process.env.DATABASE_URL || ''),
    persistenceEnabled: overrides.persistenceEnabled !== undefined
      ? overrides.persistenceEnabled
      : (process.env.COLLABORATION_PERSISTENCE_ENABLED !== 'false' && Boolean(process.env.DATABASE_URL)),
    compactionUpdateThreshold: overrides.compactionUpdateThreshold !== undefined
      ? overrides.compactionUpdateThreshold
      : parseInt(process.env.COLLABORATION_COMPACTION_THRESHOLD || '50', 10),
    compactionDebounceMs: overrides.compactionDebounceMs !== undefined
      ? overrides.compactionDebounceMs
      : parseInt(process.env.COLLABORATION_COMPACTION_DEBOUNCE_MS || '2000', 10),
  };
}
