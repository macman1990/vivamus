import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'vivamus_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

let cachedPersistedSecret: string | null = null;
let cachedSecretPath: string | null = null;

function resolveSecretFilePath(): string | null {
  const explicit = process.env['SESSION_SECRET_FILE']?.trim();
  if (explicit) return path.resolve(explicit);

  const sqlitePath = process.env['SQLITE_DB_PATH']?.trim();
  if (sqlitePath) {
    if (sqlitePath === ':memory:') return null;
    return path.join(path.dirname(path.resolve(sqlitePath)), '.vivamus-session-secret');
  }

  return path.resolve(process.cwd(), 'data', '.vivamus-session-secret');
}

export function getSessionSecret(): string {
  const envSecret = process.env['SESSION_SECRET']?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  const secretPath = resolveSecretFilePath();
  if (!secretPath) {
    if (!cachedPersistedSecret) {
      cachedPersistedSecret = crypto.randomBytes(48).toString('hex');
    }
    return cachedPersistedSecret;
  }

  if (cachedPersistedSecret && cachedSecretPath === secretPath) {
    return cachedPersistedSecret;
  }

  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) {
        cachedPersistedSecret = existing;
        cachedSecretPath = secretPath;
        return existing;
      }
    }
  } catch {
    // Fall through to generate a fresh secret file
  }

  const dir = path.dirname(secretPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  const generated = crypto.randomBytes(48).toString('hex');
  try {
    fs.writeFileSync(secretPath, generated, { mode: 0o600, flag: 'wx' });
    cachedPersistedSecret = generated;
    cachedSecretPath = secretPath;
    return generated;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) {
        cachedPersistedSecret = existing;
        cachedSecretPath = secretPath;
        return existing;
      }
    }
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    cachedPersistedSecret = generated;
    cachedSecretPath = secretPath;
    return generated;
  }
}

export function resetSessionSecretCacheForTest(): void {
  cachedPersistedSecret = null;
  cachedSecretPath = null;
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(plain, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export interface SessionPayload {
  userId: number;
  uid: string;
  companyId: number | null;
  role: string;
  employeeId: number | null;
  jti: string;
  iatMs: number;
  exp: number;
}

let lastIssuedAtMs = 0;

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp' | 'jti' | 'iatMs'>,
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const nowMs = Date.now();
  const iatMs = nowMs > lastIssuedAtMs ? nowMs : lastIssuedAtMs + 1;
  lastIssuedAtMs = iatMs;

  const fullPayload: SessionPayload = {
    ...payload,
    jti: crypto.randomBytes(16).toString('hex'),
    iatMs,
    exp: Math.floor(nowMs / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `vva.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('vva.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!parsed.userId || !parsed.jti || typeof parsed.iatMs !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string, ttlSeconds = SESSION_TTL_SECONDS): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${ttlSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.trim().length > 0) {
    return true;
  }

  const origin = req.headers['origin'];
  const expectedHost = (req.headers['x-forwarded-host'] || req.headers['host'] || '').toString().split(',')[0]?.trim();
  if (typeof origin === 'string' && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) return true;
    } catch {
      return false;
    }
  }

  return false;
}
