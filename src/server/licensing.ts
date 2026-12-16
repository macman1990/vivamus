import crypto from 'node:crypto';
import os from 'node:os';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { systemConfig } from '../db/tables.ts';

export type LicenseMode = 'OFFLINE_STANDALONE' | 'OFFLINE_SIGNED' | 'ONLINE_SERVER';
export type LicenseValidationStatus =
  | 'ACTIVE'
  | 'EXPIRED'
  | 'INVALID'
  | 'DEVICE_MISMATCH'
  | 'SEAT_LIMIT_EXCEEDED';

export interface SignedLicensePayload {
  v: 1;
  company: string;
  tier: 'STANDARD' | 'PRO' | 'ENTERPRISE';
  maxEmployees?: number | null;
  deviceId?: string | null;
  issuedAt: string;
  expiresAt?: string | null;
}

export interface LicenseValidationResult {
  valid: boolean;
  mode: LicenseMode;
  status: LicenseValidationStatus;
  tier: string;
  deviceId: string;
  licenseKeyMasked: string | null;
  expiresAt: string | null;
  maxEmployees: number | null;
  offlineReady: boolean;
  licenseServerConfigured: boolean;
  message: string;
}

function normalizePemKey(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.includes('BEGIN PUBLIC KEY') || trimmed.includes('BEGIN PRIVATE KEY')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    if (decoded.includes('BEGIN PUBLIC KEY') || decoded.includes('BEGIN PRIVATE KEY')) {
      return decoded;
    }
  } catch {
    // Ignore decode failure
  }
  return null;
}

export function maskLicenseKey(key: string | null | undefined): string | null {
  if (!key) return null;
  if (key.length <= 16) return key;
  return `${key.slice(0, 10)}...${key.slice(-6)}`;
}

export function generateStandaloneLicenseKey(companyId: number, deviceId: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`vivamus-standalone:${companyId}:${deviceId}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `VIV-LOCAL-${deviceId}-${digest}`;
}

export function signOfflineLicensePayload(
  payload: SignedLicensePayload,
  privateKeyPem: string,
): string {
  const normalizedPrivate = normalizePemKey(privateKeyPem);
  if (!normalizedPrivate) {
    throw new Error('Invalid Ed25519 private key PEM');
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .sign(null, Buffer.from(encoded, 'utf8'), normalizedPrivate)
    .toString('base64url');
  return `VIV1.${encoded}.${signature}`;
}

export function verifyOfflineSignedLicense(
  licenseKey: string,
  currentDeviceId: string,
  employeeCount: number,
  publicKeyOverride?: string,
): Omit<LicenseValidationResult, 'licenseServerConfigured'> {
  const parts = licenseKey.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'VIV1' || !parts[1] || !parts[2]) {
    return {
      valid: false,
      mode: 'OFFLINE_SIGNED',
      status: 'INVALID',
      tier: 'ENTERPRISE',
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: 'Malformed offline license key format (expected VIV1.<payload>.<signature>).',
    };
  }

  const publicKeyPem = normalizePemKey(publicKeyOverride ?? process.env['LICENSE_PUBLIC_KEY']);
  if (!publicKeyPem) {
    return {
      valid: false,
      mode: 'OFFLINE_SIGNED',
      status: 'INVALID',
      tier: 'ENTERPRISE',
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: 'Signed license verification requires LICENSE_PUBLIC_KEY, or switch to Local Standalone mode.',
    };
  }

  try {
    const [, encodedPayload, encodedSig] = parts;
    const isSigValid = crypto.verify(
      null,
      Buffer.from(encodedPayload, 'utf8'),
      publicKeyPem,
      Buffer.from(encodedSig, 'base64url'),
    );

    if (!isSigValid) {
      return {
        valid: false,
        mode: 'OFFLINE_SIGNED',
        status: 'INVALID',
        tier: 'ENTERPRISE',
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: null,
        maxEmployees: null,
        offlineReady: true,
        message: 'Invalid offline license cryptographic signature.',
      };
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as SignedLicensePayload;

    if (payload.deviceId && payload.deviceId !== currentDeviceId) {
      return {
        valid: false,
        mode: 'OFFLINE_SIGNED',
        status: 'DEVICE_MISMATCH',
        tier: payload.tier || 'ENTERPRISE',
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt ?? null,
        maxEmployees: payload.maxEmployees ?? null,
        offlineReady: true,
        message: `License is bound to device ${payload.deviceId}, current device is ${currentDeviceId}.`,
      };
    }

    if (payload.expiresAt && new Date(payload.expiresAt).getTime() < Date.now()) {
      return {
        valid: false,
        mode: 'OFFLINE_SIGNED',
        status: 'EXPIRED',
        tier: payload.tier || 'ENTERPRISE',
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt,
        maxEmployees: payload.maxEmployees ?? null,
        offlineReady: true,
        message: `Offline license expired on ${payload.expiresAt.slice(0, 10)}.`,
      };
    }

    if (
      typeof payload.maxEmployees === 'number' &&
      payload.maxEmployees > 0 &&
      employeeCount > payload.maxEmployees
    ) {
      return {
        valid: false,
        mode: 'OFFLINE_SIGNED',
        status: 'SEAT_LIMIT_EXCEEDED',
        tier: payload.tier || 'ENTERPRISE',
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt ?? null,
        maxEmployees: payload.maxEmployees,
        offlineReady: true,
        message: `Active employees (${employeeCount}) exceed licensed seat limit (${payload.maxEmployees}).`,
      };
    }

    return {
      valid: true,
      mode: 'OFFLINE_SIGNED',
      status: 'ACTIVE',
      tier: payload.tier || 'ENTERPRISE',
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: payload.expiresAt ?? null,
      maxEmployees: payload.maxEmployees ?? null,
      offlineReady: true,
      message: 'Verified offline signed license certificate.',
    };
  } catch {
    return {
      valid: false,
      mode: 'OFFLINE_SIGNED',
      status: 'INVALID',
      tier: 'ENTERPRISE',
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: 'Corrupted offline license payload.',
    };
  }
}

export async function getOrCreateInstallationDeviceId(): Promise<string> {
  const existing = await db
    .select()
    .from(systemConfig)
    .where(eq(systemConfig.key, 'installation_device_id'))
    .limit(1);

  const existingVal = existing[0]?.value as { deviceId?: string } | undefined;
  if (existingVal?.deviceId) {
    return existingVal.deviceId;
  }

  const hostFingerprint = crypto
    .createHash('sha256')
    .update(`${os.hostname()}|${os.platform()}|${os.arch()}|${os.cpus()[0]?.model ?? 'cpu'}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  const instanceNonce = crypto.randomBytes(2).toString('hex').toUpperCase();
  const deviceId = `PC-${hostFingerprint}-${instanceNonce}`;

  try {
    await db.insert(systemConfig).values({
      key: 'installation_device_id',
      value: { deviceId },
      description: 'Persistent single-PC installation identifier for offline license binding',
    });
  } catch {
    const retry = await db
      .select()
      .from(systemConfig)
      .where(eq(systemConfig.key, 'installation_device_id'))
      .limit(1);
    const retryVal = retry[0]?.value as { deviceId?: string } | undefined;
    if (retryVal?.deviceId) return retryVal.deviceId;
  }

  return deviceId;
}

export async function validateCompanyLicense(
  company: {
    id: number;
    licenseKey?: string | null;
    licenseStatus?: string | null;
    subscriptionTier?: string | null;
    trialEndsAt?: Date | null;
  },
  employeeCount = 0,
): Promise<LicenseValidationResult> {
  const deviceId = await getOrCreateInstallationDeviceId();
  const licenseServerUrl = process.env['LICENSE_SERVER_URL']?.trim();
  const licenseServerConfigured = Boolean(licenseServerUrl);
  const key = company.licenseKey?.trim() || null;

  // Signed offline certificate (VIV1.<payload>.<sig>)
  if (key?.startsWith('VIV1.')) {
    const signedResult = verifyOfflineSignedLicense(key, deviceId, employeeCount);
    return {
      ...signedResult,
      licenseServerConfigured,
    };
  }

  // Optional external license sync ONLY when explicitly configured; falls back gracefully when offline
  if (licenseServerUrl && key && !key.startsWith('VIV-LOCAL-')) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const response = await fetch(`${licenseServerUrl.replace(/\/$/, '')}/api/licenses/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: key, deviceId, employeeCount }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (response.ok) {
        const body = (await response.json()) as {
          valid?: boolean;
          status?: LicenseValidationStatus;
          tier?: string;
          expiresAt?: string | null;
          maxEmployees?: number | null;
          message?: string;
        };
        return {
          valid: Boolean(body.valid),
          mode: 'ONLINE_SERVER',
          status: body.status ?? (body.valid ? 'ACTIVE' : 'INVALID'),
          tier: body.tier ?? company.subscriptionTier ?? 'ENTERPRISE',
          deviceId,
          licenseKeyMasked: maskLicenseKey(key),
          expiresAt: body.expiresAt ?? null,
          maxEmployees: body.maxEmployees ?? null,
          offlineReady: true,
          licenseServerConfigured: true,
          message: body.message ?? 'Validated via configured license server.',
        };
      }
    } catch {
      // Offline / unreachable: continue with local standalone validation so desktop operation is never interrupted
    }
  }

  const standaloneKey = key && key.startsWith('VIV-LOCAL-')
    ? key
    : generateStandaloneLicenseKey(company.id, deviceId);

  return {
    valid: true,
    mode: 'OFFLINE_STANDALONE',
    status: 'ACTIVE',
    tier: company.subscriptionTier || 'ENTERPRISE',
    deviceId,
    licenseKeyMasked: maskLicenseKey(standaloneKey),
    expiresAt: company.trialEndsAt ? company.trialEndsAt.toISOString() : null,
    maxEmployees: null,
    offlineReady: true,
    licenseServerConfigured,
    message: 'Standalone single-PC offline license active (no external server required).',
  };
}
