type LogLevel = 'info' | 'warn' | 'error' | 'debug';

/**
 * Minimal structured logger (JSON lines). Never pass credentials,
 * tokens or browser connection URLs in `context`.
 */
function log(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const entry = { level, time: new Date().toISOString(), message, ...context };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (message: string, context?: Record<string, unknown>) => log('info', message, context),
  warn: (message: string, context?: Record<string, unknown>) => log('warn', message, context),
  error: (message: string, context?: Record<string, unknown>) => log('error', message, context),
  debug: (message: string, context?: Record<string, unknown>) => {
    if (process.env.NODE_ENV !== 'production') log('debug', message, context);
  },
};
