#!/usr/bin/env node
/**
 * Vivamus Attendance — Offline License Generator (Ed25519)
 *
 * Usage:
 *   1) Generate a vendor Ed25519 keypair:
 *      node scripts/generate-license.mjs --keygen
 *
 *   2) Sign an offline license key (no internet/server required on target PC):
 *      set VIVAMUS_LICENSE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----..."
 *      node scripts/generate-license.mjs --company "Vivamus" --tier ENTERPRISE --device PC-XXXXXXXX-XXXX --days 365
 */
import crypto from 'node:crypto';

const args = process.argv.slice(2);

function getArg(flag) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

if (args.includes('--keygen')) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  console.log('=== Vivamus Ed25519 Offline Licensing Keypair ===\n');
  console.log('1) Embed into application environment (.env LICENSE_PUBLIC_KEY):');
  console.log(`LICENSE_PUBLIC_KEY=${Buffer.from(publicKey, 'utf8').toString('base64')}\n`);
  console.log('2) Keep PRIVATE on your vendor workstation (VIVAMUS_LICENSE_PRIVATE_KEY):');
  console.log(`VIVAMUS_LICENSE_PRIVATE_KEY=${Buffer.from(privateKey, 'utf8').toString('base64')}\n`);
  process.exit(0);
}

const rawPrivate = getArg('--private-key') || process.env['VIVAMUS_LICENSE_PRIVATE_KEY'];
if (!rawPrivate) {
  console.error('Error: Provide VIVAMUS_LICENSE_PRIVATE_KEY env var or --private-key, or run --keygen first.');
  process.exit(1);
}

const privatePem = rawPrivate.includes('BEGIN PRIVATE KEY')
  ? rawPrivate.replace(/\\n/g, '\n')
  : Buffer.from(rawPrivate, 'base64').toString('utf8');

const company = getArg('--company') || 'Vivamus';
const tier = (getArg('--tier') || 'ENTERPRISE').toUpperCase();
const deviceId = getArg('--device') || null;
const maxEmployeesRaw = getArg('--max-employees');
const daysRaw = getArg('--days');

const now = new Date();
const expiresAt = daysRaw
  ? new Date(now.getTime() + Number(daysRaw) * 86_400_000).toISOString()
  : null;

const payload = {
  v: 1,
  company,
  tier,
  maxEmployees: maxEmployeesRaw ? Number(maxEmployeesRaw) : null,
  deviceId,
  issuedAt: now.toISOString(),
  expiresAt,
};

const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const sig = crypto.sign(null, Buffer.from(encoded, 'utf8'), privatePem).toString('base64url');

console.log(`VIV1.${encoded}.${sig}`);
