import type { NextFunction, Request, Response } from 'express';

interface WindowEntry {
  timestamps: number[];
}

interface FailureEntry {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number | null;
}

const ipWindowStore = new Map<string, WindowEntry>();
const failureStore = new Map<string, FailureEntry>();

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createIpRateLimiter(options?: {
  keyPrefix: string;
  windowMs?: number;
  maxRequests?: number;
}) {
  const keyPrefix = options?.keyPrefix ?? 'auth';
  return (req: Request, res: Response, next: NextFunction): void => {
    const windowMs = options?.windowMs ?? Number(process.env['RATE_LIMIT_WINDOW_MS'] || 5 * 60 * 1000);
    const maxRequests = options?.maxRequests ?? Number(process.env['RATE_LIMIT_MAX_ATTEMPTS'] || 30);
    const now = Date.now();
    const key = `${keyPrefix}:${getClientIp(req)}`;

    let entry = ipWindowStore.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      ipWindowStore.set(key, entry);
    }

    entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);
    if (entry.timestamps.length >= maxRequests) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too many authentication attempts. Please try again later.',
      });
      return;
    }

    entry.timestamps.push(now);
    next();
  };
}

export function isAuthTargetThrottled(
  req: Request,
  scope: string,
  identifier: string,
): { throttled: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;
  const entry = failureStore.get(key);
  if (!entry || !entry.lockedUntilMs) {
    return { throttled: false, retryAfterSec: 0 };
  }
  if (entry.lockedUntilMs <= now) {
    failureStore.delete(key);
    return { throttled: false, retryAfterSec: 0 };
  }
  return {
    throttled: true,
    retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntilMs - now) / 1000)),
  };
}

export function recordAuthTargetFailure(
  req: Request,
  scope: string,
  identifier: string,
  options?: { maxFailures?: number; windowMs?: number; lockoutMs?: number },
): void {
  const now = Date.now();
  const maxFailures = options?.maxFailures ?? 5;
  const windowMs = options?.windowMs ?? 15 * 60 * 1000;
  const lockoutMs = options?.lockoutMs ?? 15 * 60 * 1000;
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;

  const existing = failureStore.get(key);
  if (!existing || now - existing.windowStartMs > windowMs) {
    failureStore.set(key, {
      failures: 1,
      windowStartMs: now,
      lockedUntilMs: maxFailures <= 1 ? now + lockoutMs : null,
    });
    return;
  }

  existing.failures += 1;
  if (existing.failures >= maxFailures) {
    existing.lockedUntilMs = now + lockoutMs;
  }
}

export function clearAuthTargetFailures(req: Request, scope: string, identifier: string): void {
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;
  failureStore.delete(key);
}

export function resetRateLimitersForTest(): void {
  ipWindowStore.clear();
  failureStore.clear();
}
