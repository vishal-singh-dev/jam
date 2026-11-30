/**
 * Application entry point for the Hocuspocus collaboration server.
 */

import { CollaborationServer } from './server.js';
import { StructuredLogger } from './logger.js';

const logger = new StructuredLogger(process.env.LOG_LEVEL || 'INFO');
const server = new CollaborationServer({ logger });

async function main(): Promise<void> {
  try {
    await server.start();

    const shutdown = async (signal: string) => {
      logger.info('graceful_shutdown_initiated', { signal });
      await server.stop();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    logger.error('failed_to_start_collaboration_server', { error: String(error) });
    process.exit(1);
  }
}

main();
