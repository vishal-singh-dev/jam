/**
 * Structured JSON logger for the collaboration service.
 */

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

const LOG_LEVEL_PRIORITIES: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

export class StructuredLogger {
  private currentLevel: LogLevel;

  constructor(level: string = 'INFO') {
    const normalized = level.toUpperCase() as LogLevel;
    this.currentLevel = LOG_LEVEL_PRIORITIES[normalized] !== undefined ? normalized : 'INFO';
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVEL_PRIORITIES[level] >= LOG_LEVEL_PRIORITIES[this.currentLevel];
  }

  private emit(level: LogLevel, event: string, meta: Record<string, unknown> = {}): void {
    if (!this.shouldLog(level)) return;

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'collaboration',
      event,
      ...meta,
    };

    const serialized = JSON.stringify(entry);
    if (level === 'ERROR') {
      console.error(serialized);
    } else if (level === 'WARN') {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
  }

  debug(event: string, meta?: Record<string, unknown>): void {
    this.emit('DEBUG', event, meta);
  }

  info(event: string, meta?: Record<string, unknown>): void {
    this.emit('INFO', event, meta);
  }

  warn(event: string, meta?: Record<string, unknown>): void {
    this.emit('WARN', event, meta);
  }

  error(event: string, meta?: Record<string, unknown>): void {
    this.emit('ERROR', event, meta);
  }
}
