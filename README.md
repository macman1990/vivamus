# Vivamus Attendance

Production-ready LAN-based HR & Attendance Management System built with React 19, TypeScript, Express, Drizzle ORM, SQLite / PostgreSQL, Electron, and Progressive Web App (PWA) support.

## Core Capabilities

- **Central LAN Server & Electron Desktop**: Run as a central Windows LAN server (`0.0.0.0:3000`) with optional HTTPS and strict LAN CORS, or switch Electron clients seamlessly between `Standalone` and `Central LAN Client` modes.
- **Employee Mobile PWA**: Installable PWA with offline-resilient punch queue (`PORTAL` & `KIOSK`), server-validated timestamps, and employee self-service PIN updates (`POST /api/auth/change-password`).
- **Role-Based Access Control (RBAC)**: Strict company & department isolation for `SUPER_ADMIN`, `HR_MANAGER`, `SUPERVISOR`, and `EMPLOYEE`, signed HTTP-only session cookies, session revocation, and rate-limited authentication.
- **Shift & Attendance Engine**: Supports `FIXED`, `OVERNIGHT`, and `FLEXIBLE` shifts, grace periods, breaks, approved permissions, overtime review workflows, and closed-month payroll locking.
- **Automated WAL-Safe Backups & Restore Verification**: Scheduled + on-demand SQLite `VACUUM INTO` / PostgreSQL backups with SHA-256 checksums, isolated temp integrity checks, and rollback-safe restore.
- **SQLite-to-PostgreSQL Migration**: Idempotent, ID-preserving migration script (`scripts/migrate-sqlite-to-postgres.ts`) with dry-run auditing and exact count verification.
- **Office GPS Geofencing & ZKTeco Adapter**: Configurable Haversine office geofence validation plus ZKTeco terminal registry, TCP port `4370` reachability checks, and idempotent CSV/JSON punch log imports.

## Quick Commands

```bash
# Development server (Vite + Express on port 3000)
npm run dev

# Run automated test suite
npx vitest run

# Build production web & Electron/server bundles
npm run build
npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/server.mjs
npx esbuild electron/main.ts --bundle --platform=node --format=esm --external:electron --outfile=electron-dist/main.mjs
npx esbuild electron/preload.ts --bundle --platform=node --format=cjs --external:electron --outfile=electron-dist/preload.cjs

# Start production Central LAN Server
npm run start
```

See [docs/DEPLOYMENT_GUIDE.md](./docs/DEPLOYMENT_GUIDE.md) for Windows service installation, LAN HTTPS certificate generation, PostgreSQL migration, firewall rules, and Electron packaging on `D:\vivamus`.
