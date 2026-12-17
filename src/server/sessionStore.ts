import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { systemConfig } from '../db/tables.ts';

const REVOKED_JTI_KEY = 'session_revocations';
const USER_MIN_IAT_KEY = 'session_user_min_iat';

const revokedJtiCache = new Map<string, number>();
const userMinIatCache = new Map<number, number>();
let hydratedFromDb = false;

async function ensureHydrated(): Promise<void> {
  if (hydratedFromDb) return;
  try {
    const [jtiRow] = await db.select().from(systemConfig).where(eq(systemConfig.key, REVOKED_JTI_KEY)).limit(1);
    if (jtiRow?.value && typeof jtiRow.value === 'object') {
      const nowSec = Math.floor(Date.now() / 1000);
      for (const [jti, exp] of Object.entries(jtiRow.value)) {
        if (typeof exp === 'number' && exp > nowSec) {
          revokedJtiCache.set(jti, exp);
        }
      }
    }

    const [minIatRow] = await db.select().from(systemConfig).where(eq(systemConfig.key, USER_MIN_IAT_KEY)).limit(1);
    if (minIatRow?.value && typeof minIatRow.value === 'object') {
      for (const [uidStr, minIat] of Object.entries(minIatRow.value)) {
        const uid = Number(uidStr);
        if (Number.isInteger(uid) && typeof minIat === 'number') {
          userMinIatCache.set(uid, minIat);
        }
      }
    }
    hydratedFromDb = true;
  } catch {
    // Allow first-boot calls before tables exist
  }
}

async function persistMap(key: string, payload: Record<string, number>, description: string): Promise<void> {
  try {
    const existing = await db.select().from(systemConfig).where(eq(systemConfig.key, key)).limit(1);
    if (existing[0]) {
      await db
        .update(systemConfig)
        .set({ value: payload, updatedAt: new Date() })
        .where(eq(systemConfig.key, key));
    } else {
      await db.insert(systemConfig).values({
        key,
        value: payload,
        description,
      });
    }
  } catch (err) {
    console.error('Failed to persist session revocation state:', err);
  }
}

export async function revokeSessionToken(jti: string, exp: number): Promise<void> {
  await ensureHydrated();
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [k, v] of revokedJtiCache.entries()) {
    if (v <= nowSec) revokedJtiCache.delete(k);
  }
  revokedJtiCache.set(jti, exp);
  const obj: Record<string, number> = {};
  for (const [k, v] of revokedJtiCache.entries()) {
    obj[k] = v;
  }
  await persistMap(REVOKED_JTI_KEY, obj, 'Revoked session token IDs');
}

export async function revokeUserSessions(userId: number): Promise<number> {
  await ensureHydrated();
  const prev = userMinIatCache.get(userId) ?? 0;
  const cutoff = Math.max(Date.now(), prev + 1);
  userMinIatCache.set(userId, cutoff);

  const obj: Record<string, number> = {};
  for (const [k, v] of userMinIatCache.entries()) {
    obj[String(k)] = v;
  }
  await persistMap(USER_MIN_IAT_KEY, obj, 'Per-user minimum valid session issued-at timestamp');
  return cutoff;
}

export async function isSessionInvalidated(userId: number, jti: string, iatMs: number): Promise<boolean> {
  await ensureHydrated();
  const revokedExp = revokedJtiCache.get(jti);
  if (revokedExp && revokedExp > Math.floor(Date.now() / 1000)) {
    return true;
  }
  const minIat = userMinIatCache.get(userId);
  if (minIat !== undefined && iatMs <= minIat) {
    return true;
  }
  return false;
}

export function resetSessionStoreCacheForTest(): void {
  revokedJtiCache.clear();
  userMinIatCache.clear();
  hydratedFromDb = false;
}
