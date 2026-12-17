# Vivamus Attendance — Production LAN Deployment & Operations Guide

## 1. Architecture Overview

Vivamus Attendance supports two deployment topologies:

1. **Central LAN Server + Clients (Recommended for Multi-User Operations)**
   - **Central Server (`D:\vivamus` on Windows)**: Runs Node.js Express + API + built React SPA (`npm run start`) bound to `0.0.0.0:3000` (with optional LAN HTTPS).
   - **Database**: Local SQLite in WAL mode (`./data/vivamus-attendance.db`) by default, or central PostgreSQL (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_PORT`).
   - **Desktop Clients (Electron)**: Connect to the Central LAN Server via `LAN_CLIENT` mode (Tray menu -> *Configure Central Server Connection*, or **System Settings -> Desktop Connection Mode**, or `VIVAMUS_SERVER_URL`).
   - **Mobile Employees (PWA)**: Access the server over LAN HTTPS (`https://<LAN_IP>:3000`), sign in with Employee ID + PIN, install to home screen, check in/out, view balances/history, and queue punches if temporarily offline.

2. **Standalone Single-PC Mode**
   - Each Electron installation runs an embedded local Express server backed by its own local SQLite database.

---

## 2. Central LAN Server Setup (Windows `D:\vivamus`)

### Step 1: Configure Environment (`.env`)
Copy `.env.example` to `.env` in `D:\vivamus` and set:

```env
NODE_ENV=production
BIND_HOST=0.0.0.0
PORT=3000
LAN_PUBLIC_URL=https://192.168.1.50:3000
ALLOWED_LAN_ORIGINS=https://192.168.1.50:3000,http://192.168.1.50:3000
SESSION_SECRET=<generate-64-char-random-hex>

# Optional TLS (required for Mobile PWA install + Browser GPS over LAN)
HTTPS_CERT_PATH=D:\vivamus\certs\vivamus-lan.crt
HTTPS_KEY_PATH=D:\vivamus\certs\vivamus-lan.key
HTTPS_CA_PATH=D:\vivamus\certs\vivamus-ca.crt

# Automated WAL Backups & Logs
BACKUP_DIR=D:\vivamus\backups
BACKUP_INTERVAL_HOURS=12
BACKUP_RETENTION_COUNT=14
LOG_DIR=D:\vivamus\logs
```

### Step 2: Generate LAN HTTPS Certificate (Recommended)
Browser PWA installability (`beforeinstallprompt`), Service Workers, and Mobile GPS (`navigator.geolocation`) require a secure HTTPS origin on non-localhost LAN IP addresses:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\generate-lan-cert.ps1 -LanIp "192.168.1.50" -Hostname "vivamus-hr.local"
```

Then trust `D:\vivamus\certs\vivamus-ca.crt` on client devices:
- **Windows PCs**: `certutil -addstore -f "Root" "D:\vivamus\certs\vivamus-ca.crt"`
- **Android**: *Settings -> Security -> Encryption & credentials -> Install a certificate -> CA certificate*
- **iOS / iPadOS**: Install the profile from `vivamus-ca.crt`, then enable full trust in *Settings -> General -> About -> Certificate Trust Settings*

### Step 3: Build Server & Install Auto-Start Service + Firewall Rule
Run PowerShell **as Administrator** inside `D:\vivamus`:

```powershell
npm run build
npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/server.mjs
powershell -ExecutionPolicy Bypass -File .\scripts\install-windows-service.ps1 -AppDir "D:\vivamus" -Port 3000
```

Verify health:
```powershell
curl https://192.168.1.50:3000/api/health
```

---

## 3. PostgreSQL Migration & Rollback Plan

Vivamus Attendance runs on SQLite out of the box and supports migrating existing SQLite records (without losing IDs or timestamps) into PostgreSQL 15+.

### Migration Procedure
1. Create an empty target database in PostgreSQL and apply schema via Drizzle:
   ```powershell
   $env:SQL_HOST="127.0.0.1"
   $env:SQL_PORT="5432"
   $env:SQL_DB_NAME="vivamus_hr"
   $env:SQL_USER="vivamus"
   $env:SQL_PASSWORD="<strong-password>"
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
2. Run a dry-run audit of your active SQLite database first:
   ```powershell
   npx tsx scripts/migrate-sqlite-to-postgres.ts --dry-run
   ```
3. Run the live atomic migration (creates a pre-migration WAL snapshot automatically, migrates all 20 tables in FK order inside a transaction, resets `SERIAL` sequences, and verifies exact row-count parity before `COMMIT`):
   ```powershell
   npx tsx scripts/migrate-sqlite-to-postgres.ts
   ```
4. Add `SQL_HOST`, `SQL_PORT`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` to `.env` and restart the Central Server. `/api/health` will report `"databaseEngine": "postgresql"`.

### Rollback Procedure
- Your SQLite file `./data/vivamus-attendance.db` is **never modified or deleted** by the PostgreSQL migration, and an additional timestamped snapshot is saved under `./backups/pre-pg-migration-*.db`.
- To roll back immediately, comment out `SQL_*` in `.env` and restart the service.

---

## 4. Automated Backups & Restore Verification

- **SQLite Mode**: Uses atomic `VACUUM INTO` (safe while WAL mode is active under concurrent reads/writes), verifies `PRAGMA integrity_check`, computes SHA-256 checksums in `.meta.json`, and prunes older archives according to `BACKUP_RETENTION_COUNT`.
- **Verification**: Use **System Settings -> Recent System Backups -> Verify** (`POST /api/admin/backups/verify`) to test checksum parity and inspect/verify an isolated copy in OS temp storage without touching production data.
- **Restore**: Clicking **Restore** automatically saves a `pre-restore` snapshot of the current database before replacing it.
- **PostgreSQL Mode**: Uses `pg_dump` when available in `PATH` (or verified JSON logical snapshot fallback when `pg_dump` is unavailable).

---

## 5. Desktop Packaging on Windows (`D:\vivamus`)

Because Windows drive `C:` temp/cache folders can run low on space during Electron downloads, `scripts\build-windows.ps1` automatically redirects `TEMP`, `TMP`, `ELECTRON_CACHE`, and `ELECTRON_BUILDER_CACHE` to `D:\vivamus-build-tmp` and `D:\vivamus-electron-cache`.

Run:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1
```

Outputs are generated in `D:\vivamus\release\`.

---

## 6. Employee PWA Installation & Self-Service

1. Employees open `https://<LAN_IP>:3000` on their phone or workstation.
2. Sign in with **Employee Code + Personal PIN** (employees can change their PIN anytime in **Self-Service -> Change Personal PIN**, which immediately syncs portal + kiosk PIN hashes and revokes prior sessions).
3. Click **Install App** in the header/login screen (or iOS Safari *Share -> Add to Home Screen*).
4. If the connection drops, punches stored offline are queued locally and automatically reconciled when connectivity returns (timestamps differing by >15 minutes from server time are flagged for HR review).

---

## 7. GPS Geofencing & ZKTeco Biometric Devices

- **GPS Geofencing**: Configured per company under **System Settings -> Office GPS Geofencing**. Uses server-side Haversine validation. Browser GPS is not anti-spoof proof and requires trusted HTTPS on mobile LAN; soft-warning mode flags out-of-range punches in **Live Attendance -> Exceptions** without locking out legitimate staff if GPS fails indoors.
- **ZKTeco Hardware**: Configured under **System Settings -> ZKTeco Biometric Hardware Adapter**. Tests real TCP reachability on port `4370` and provides idempotent punch log import (`zkteco:<deviceId>:<eventId>`). Real-time binary SDK polling requires deploying a vendor ZKTeco SDK bridge service on the LAN host.
