import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { systemConfig } from '../db/tables.ts';

export interface GeofencePolicy {
  enabled: boolean;
  enforceStrict: boolean;
  centerLat: number | null;
  centerLng: number | null;
  radiusMeters: number;
  maxAccuracyMeters: number;
  allowKioskWithoutGps: boolean;
  updatedAt?: string;
}

export interface GpsCoordsInput {
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
}

export interface GeofenceEvaluation {
  checked: boolean;
  allowed: boolean;
  status: 'DISABLED' | 'INSIDE' | 'OUT_OF_RANGE' | 'UNAVAILABLE' | 'LOW_ACCURACY' | 'SKIPPED_KIOSK';
  distanceMeters: number | null;
  flagNote?: string;
  errorMessage?: string;
}

export const DEFAULT_GEOFENCE_POLICY: GeofencePolicy = {
  enabled: false,
  enforceStrict: false,
  centerLat: null,
  centerLng: null,
  radiusMeters: 200,
  maxAccuracyMeters: 250,
  allowKioskWithoutGps: true,
};

function policyKey(companyId: number): string {
  return `geofence_policy_${companyId}`;
}

export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000; // mean Earth radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export async function getGeofencePolicy(companyId: number): Promise<GeofencePolicy> {
  const [row] = await db
    .select()
    .from(systemConfig)
    .where(eq(systemConfig.key, policyKey(companyId)))
    .limit(1);

  if (!row || !row.value || typeof row.value !== 'object') {
    return { ...DEFAULT_GEOFENCE_POLICY };
  }

  const v = row.value as Partial<GeofencePolicy>;
  return {
    enabled: Boolean(v.enabled),
    enforceStrict: Boolean(v.enforceStrict),
    centerLat: typeof v.centerLat === 'number' && Number.isFinite(v.centerLat) ? v.centerLat : null,
    centerLng: typeof v.centerLng === 'number' && Number.isFinite(v.centerLng) ? v.centerLng : null,
    radiusMeters:
      typeof v.radiusMeters === 'number' && Number.isFinite(v.radiusMeters) && v.radiusMeters >= 20
        ? Math.min(50_000, Math.round(v.radiusMeters))
        : DEFAULT_GEOFENCE_POLICY.radiusMeters,
    maxAccuracyMeters:
      typeof v.maxAccuracyMeters === 'number' && Number.isFinite(v.maxAccuracyMeters) && v.maxAccuracyMeters >= 10
        ? Math.min(10_000, Math.round(v.maxAccuracyMeters))
        : DEFAULT_GEOFENCE_POLICY.maxAccuracyMeters,
    allowKioskWithoutGps: v.allowKioskWithoutGps !== false,
    updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : undefined,
  };
}

export async function saveGeofencePolicy(
  companyId: number,
  policy: GeofencePolicy,
): Promise<GeofencePolicy> {
  const normalized: GeofencePolicy = {
    enabled: Boolean(policy.enabled),
    enforceStrict: Boolean(policy.enforceStrict),
    centerLat:
      typeof policy.centerLat === 'number' && Number.isFinite(policy.centerLat)
        ? Number(policy.centerLat.toFixed(6))
        : null,
    centerLng:
      typeof policy.centerLng === 'number' && Number.isFinite(policy.centerLng)
        ? Number(policy.centerLng.toFixed(6))
        : null,
    radiusMeters: Math.max(20, Math.min(50_000, Math.round(policy.radiusMeters || 200))),
    maxAccuracyMeters: Math.max(10, Math.min(10_000, Math.round(policy.maxAccuracyMeters || 250))),
    allowKioskWithoutGps: policy.allowKioskWithoutGps !== false,
    updatedAt: new Date().toISOString(),
  };

  const key = policyKey(companyId);
  const existing = await db.select().from(systemConfig).where(eq(systemConfig.key, key)).limit(1);
  if (existing[0]) {
    await db
      .update(systemConfig)
      .set({ value: normalized as unknown as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(systemConfig.key, key));
  } else {
    await db.insert(systemConfig).values({
      key,
      value: normalized as unknown as Record<string, unknown>,
    });
  }

  return normalized;
}

export function evaluateGeofence(
  policy: GeofencePolicy,
  coords?: GpsCoordsInput | null,
  options?: { isKiosk?: boolean },
): GeofenceEvaluation {
  if (!policy.enabled || policy.centerLat === null || policy.centerLng === null) {
    return {
      checked: false,
      allowed: true,
      status: 'DISABLED',
      distanceMeters: null,
    };
  }

  const hasCoords =
    coords &&
    typeof coords.latitude === 'number' &&
    Number.isFinite(coords.latitude) &&
    typeof coords.longitude === 'number' &&
    Number.isFinite(coords.longitude) &&
    coords.latitude >= -90 &&
    coords.latitude <= 90 &&
    coords.longitude >= -180 &&
    coords.longitude <= 180;

  if (!hasCoords) {
    if (options?.isKiosk && policy.allowKioskWithoutGps) {
      return {
        checked: false,
        allowed: true,
        status: 'SKIPPED_KIOSK',
        distanceMeters: null,
      };
    }

    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: 'UNAVAILABLE',
        distanceMeters: null,
        errorMessage: 'Office GPS geofence requires location permission on HTTPS.',
      };
    }

    return {
      checked: true,
      allowed: true,
      status: 'UNAVAILABLE',
      distanceMeters: null,
      flagNote: '[GEOFENCE_UNAVAILABLE] Punch recorded without browser GPS coordinates.',
    };
  }

  const distanceMeters = calculateHaversineMeters(
    coords.latitude!,
    coords.longitude!,
    policy.centerLat,
    policy.centerLng,
  );

  const accuracy =
    typeof coords.accuracyMeters === 'number' && Number.isFinite(coords.accuracyMeters) && coords.accuracyMeters > 0
      ? Math.round(coords.accuracyMeters)
      : null;

  if (accuracy !== null && accuracy > policy.maxAccuracyMeters && distanceMeters > policy.radiusMeters) {
    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: 'LOW_ACCURACY',
        distanceMeters,
        errorMessage: `GPS accuracy (${accuracy}m) exceeds maximum threshold (${policy.maxAccuracyMeters}m) and reported ${distanceMeters}m from office.`,
      };
    }
    return {
      checked: true,
      allowed: true,
      status: 'LOW_ACCURACY',
      distanceMeters,
      flagNote: `[GEOFENCE_LOW_ACCURACY] Distance ${distanceMeters}m with ±${accuracy}m accuracy.`,
    };
  }

  if (distanceMeters > policy.radiusMeters) {
    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: 'OUT_OF_RANGE',
        distanceMeters,
        errorMessage: `Outside office geofence (${distanceMeters}m away; allowed radius ${policy.radiusMeters}m).`,
      };
    }
    return {
      checked: true,
      allowed: true,
      status: 'OUT_OF_RANGE',
      distanceMeters,
      flagNote: `[GEOFENCE_OUT_OF_RANGE] Recorded ${distanceMeters}m from office (radius ${policy.radiusMeters}m).`,
    };
  }

  return {
    checked: true,
    allowed: true,
    status: 'INSIDE',
    distanceMeters,
  };
}
