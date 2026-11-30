/**
 * Configuration management for the Hocuspocus collaboration server.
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
  };
}
