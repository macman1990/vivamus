# Vivamus Attendance

**Smart Attendance. Better Workforce Management.**

Enterprise employee attendance, shift scheduling, leave & permission workflows, and payroll-ready monthly reporting with complete **Arabic (RTL)** and **English (LTR)** support, **Light & Dark themes**, **Standalone Offline SQLite mode**, **Central PostgreSQL multi-PC mode**, and **Windows 10/11 Desktop packaging**.

---

## 1. Deployment Modes

### Mode A: Standalone Single-PC (No Internet / No External Database Required)
By default, when `SQL_HOST` is not set (or `DB_MODE=sqlite`), **Vivamus Attendance** automatically uses Node.js's built-in **SQLite** database engine (`node:sqlite`, zero native C++ compilation required):
- **Web / Local Node Server**: Stores data in `./data/vivamus-attendance.db` (configurable via `SQLITE_DB_PATH`).
- **Windows Desktop App (`.exe`)**: Automatically embeds the Express API server inside Electron and stores all company data offline in `%APPDATA%\Vivamus Attendance\vivamus-attendance.db`.

### Mode B: Multi-PC Central PostgreSQL Server (LAN / Cloud)
When `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` are configured in `.env`, the backend connects to PostgreSQL, allowing multiple workstations and kiosk terminals to share one central database while queueing offline check-in/check-out punches locally (`src/lib/offlineQueue.ts` & `electron/sqliteCache.ts`).

### Licensing (100% Offline Ready)
- **`LICENSE_SERVER_URL` is NOT required.** Single-PC standalone deployments automatically activate in **Offline Standalone** mode (`VIV-LOCAL-*`) bound to a persistent local PC device identifier stored in SQLite.
- For future commercial distribution, `scripts/generate-license.mjs` supports Ed25519-signed offline license keys (`VIV1.<payload>.<sig>`) verified completely offline via `LICENSE_PUBLIC_KEY`.

---

## 2. Database Setup, Migrations & Seeding

### Standalone SQLite (Zero-Config)
1. Ensure **Node.js 22.14+** is installed.
2. Start the app (`npm run dev` or `npm start`) — SQLite tables (`src/db/sqliteInit.ts`) initialize automatically on first boot.
3. On first launch, complete the **Setup Wizard** (choose *Load Demo Data* for evaluation or start clean for production).

### PostgreSQL (Central Server or Docker)
1. Configure `.env` from `.env.example`:
   ```env
   SQL_HOST=localhost
   SQL_USER=vivamus_app
   SQL_PASSWORD=your_secure_password
   SQL_DB_NAME=vivamus_attendance
   SQL_ADMIN_USER=vivamus_app
   SQL_ADMIN_PASSWORD=your_secure_password
   SESSION_SECRET=replace_with_64_char_random_hex
   ```
2. Push schema migrations to PostgreSQL:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
   *(Or start backend + PostgreSQL together with `docker compose up -d`.)*
3. Seed sample demo data anytime from **System & Backup -> Load Demo Data (Evaluation)** (or click **Purge Demo Data** before production go-live).

---

## 3. Running Locally (Development & Production)

```bash
npm install
npm run build
npm start
```
Open `http://localhost:3000` in your browser.

For standalone SQLite development without PostgreSQL:
```bash
DB_MODE=sqlite npm run dev
```

---

## 4. Building the Windows x64 Installer & Portable `.exe`

On a **Windows 10 or Windows 11** machine with **Node.js 22.14+**:

### Option 1: One-Click PowerShell Script
```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
```

### Option 2: Manual Commands
```powershell
npm install
npm install --no-save electron@38.8.6 electron-builder@26.18.0
npm run build
New-Item -ItemType Directory -Force -Path electron-dist | Out-Null
npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=electron-dist/server.mjs
npx esbuild electron/main.ts --bundle --platform=node --format=esm --packages=external --outfile=electron-dist/main.mjs
npx esbuild electron/preload.ts --bundle --platform=node --format=cjs --packages=external --outfile=electron-dist/preload.cjs
npx electron-builder --win --x64 --config electron-builder.yml -c.electronVersion=38.8.6
```

### Generated Windows Outputs
1. **Windows Installer (`.exe`)**: `release/Vivamus-Attendance-Setup-1.0.0-x64.exe`
2. **Portable Executable (`.exe`)**: `release/Vivamus-Attendance-Portable-1.0.0-x64.exe`

Both executables run standalone on a single Windows PC offline using SQLite, or can connect to a central server by setting the `VIVAMUS_SERVER_URL` environment variable.

---

## 5. Administrator & User Guide

1. **Language & Theme Switching**: Click the **EN / العربية** button or the **Light / Dark** toggle in the top bar (or inside Company / System Settings). Language direction (`LTR` / `RTL`) and theme preference persist across restarts.
2. **Kiosk Mode**: Select **Kiosk** on the sign-in screen, enter Employee ID (e.g. `VIV-1001`) + PIN, and punch Check-In / Check-Out.
3. **Self-Service Portal**: Employees log in with Employee ID + PIN to view attendance stats, submit leave or permission requests, and track balances.
4. **Reports & Monthly Closing**: Export monthly attendance sheets to **Excel (.xlsx)**, **CSV (UTF-8 BOM)**, or **PDF / Print** (native Chromium RTL print-to-PDF preserves Arabic typography cleanly). Closing a month locks historical attendance edits until reopened with a logged audit reason.

---

## 6. Automated Verification

Run the unit & end-to-end SQLite API test suite:
```bash
npm test
```
