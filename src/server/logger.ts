import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEY_RE = /password|secret|pin|token|authorization|cookie|hash|privatekey|apikey/i;
const MAX_LOG_BYTES = 10 * 1024 * 1024;
const MAX_LOG_FILES = 14;

export function getLogDirectory(): string {
  return path.resolve(process.env['LOG_DIR'] || path.join(process.cwd(), 'logs'));
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) return 'Bearer [REDACTED]';
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function pruneOldLogs(logDir: string): void {
  try {
    const files = fs
      .readdirSync(logDir)
      .filter((f) => f.startsWith('vivamus-') && f.endsWith('.log'))
      .sort();
    while (files.length > MAX_LOG_FILES) {
      const oldest = files.shift();
      if (oldest) {
        fs.unlinkSync(path.join(logDir, oldest));
      }
    }
  } catch {
    // Non-fatal cleanup error
  }
}

export function writeStructuredLog(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const timestamp = new Date().toISOString();
  const safeMeta = meta ? (redactSensitive(meta) as Record<string, unknown>) : undefined;
  const entry = JSON.stringify({ timestamp, level, message, ...(safeMeta ? { meta: safeMeta } : {}) });

  if (process.env['VITEST'] !== 'true') {
    if (level === 'error') {
      console.error(entry);
    } else if (level === 'warn') {
      console.warn(entry);
    } else {
      console.log(entry);
    }
  }

  try {
    const logDir = getLogDirectory();
    fs.mkdirSync(logDir, { recursive: true });
    const day = timestamp.slice(0, 10);
    let filePath = path.join(logDir, `vivamus-${day}.log`);
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (stat.size >= MAX_LOG_BYTES) {
        filePath = path.join(logDir, `vivamus-${day}-${Date.now()}.log`);
      }
    }
    fs.appendFileSync(filePath, `${entry}\n`, 'utf8');
    pruneOldLogs(logDir);
  } catch {
    // Avoid crashing HTTP handlers on disk logging failure
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => writeStructuredLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeStructuredLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeStructuredLog('error', message, meta),
};
