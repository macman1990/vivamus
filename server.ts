import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { closeDatabaseConnections } from './src/db/index.ts';
import { requireAuth, requireRole } from './src/middleware/auth.ts';
import { startBackupScheduler, stopBackupScheduler } from './src/server/backupService.ts';
import { logger } from './src/server/logger.ts';
import { authAndSetupRouter } from './src/server/routes/authAndSetup.ts';
import { hrWorkflowsRouter } from './src/server/routes/hrWorkflows.ts';
import { workforceRouter } from './src/server/routes/workforce.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveAppAsset(...segments: string[]): string {
  const candidates = [
    path.resolve(__dirname, ...segments),
    path.resolve(__dirname, '..', ...segments),
    path.resolve(process.cwd(), ...segments),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0]!;
}

export function buildAllowedLanOrigins(): Set<string> {
  const origins = new Set<string>();
  const raw = process.env['ALLOWED_LAN_ORIGINS'] || '';
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim().replace(/\/+$/, '');
    if (trimmed) origins.add(trimmed);
  }
  const publicUrl = (process.env['LAN_PUBLIC_URL'] || '').trim().replace(/\/+$/, '');
  if (publicUrl) origins.add(publicUrl);
  return origins;
}

export interface CreateAppOptions {
  embeddedDesktop?: boolean;
}

export function isSameServerOrigin(
  origin: string | undefined,
  requestHost: string | undefined,
  requestProtocol: string | undefined,
): boolean {
  if (!origin || !requestHost) return false;
  const trimmedHost = requestHost.trim();
  if (!trimmedHost || /[/@\\?\s#]/.test(trimmedHost)) {
    return false;
  }
  try {
    const originUrl = new URL(origin.trim());
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      return false;
    }
    const scheme = requestProtocol?.toLowerCase() === 'https' ? 'https' : 'http';
    const hostUrl = new URL(`${scheme}://${trimmedHost}`);
    if (
      hostUrl.username ||
      hostUrl.password ||
      hostUrl.pathname !== '/' ||
      hostUrl.search ||
      hostUrl.hash
    ) {
      return false;
    }
    return originUrl.origin === hostUrl.origin;
  } catch {
    return false;
  }
}

export function isOriginAllowedForLanCors(
  origin: string | undefined,
  isProd: boolean,
  isEmbeddedDesktop = process.env['VIVAMUS_EMBEDDED_DESKTOP'] === 'true',
  requestContext?: { host?: string; protocol?: string },
): boolean {
  if (!origin) return true; // Non-browser client or request without Origin header
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const allowlist = buildAllowedLanOrigins();
  if (allowlist.has(cleanOrigin)) return true;

  // Allow same-origin requests served directly by this server (e.g. Electron LAN_CLIENT or mobile PWA)
  if (requestContext && isSameServerOrigin(cleanOrigin, requestContext.host, requestContext.protocol)) {
    return true;
  }

  // Allow HTTP/HTTPS loopback origins only in development or trusted Electron embedded desktop mode
  try {
    const u = new URL(cleanOrigin);
    const isLoopback =
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname === '[::1]' ||
        u.hostname === '::1');
    if ((!isProd || isEmbeddedDesktop) && isLoopback) {
      return true;
    }
    if (u.protocol === 'app:') return true;
  } catch {
    return false;
  }
  return false;
}

export async function createApp(options?: CreateAppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const isProd = process.env['NODE_ENV'] === 'production';
  const isEmbeddedDesktop =
    options?.embeddedDesktop === true || process.env['VIVAMUS_EMBEDDED_DESKTOP'] === 'true';

  // Strict LAN CORS: never wildcard '*' on authenticated endpoints
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Vary', 'Origin');
      if (
        isOriginAllowedForLanCors(origin, isProd, isEmbeddedDesktop, {
          host: req.headers.host,
          protocol: req.protocol,
        })
      ) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Requested-With',
        );
      } else if (req.path.startsWith('/api')) {
        if (req.method === 'OPTIONS') {
          res.status(403).end();
          return;
        }
        res.status(403).json({ error: 'CORS origin not permitted by server LAN policy' });
        return;
      }
    }

    if (req.method === 'OPTIONS' && req.path.startsWith('/api')) {
      res.status(204).end();
      return;
    }
    next();
  });

  // Baseline security headers (preserve embedded AI Studio frame compatibility; allow same-origin geolocation)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()');
    next();
  });

  app.use(express.json({ limit: '5mb' }));

  app.get(
    '/api/downloads/source-zip',
    requireAuth,
    requireRole('SUPER_ADMIN'),
    (_req, res) => {
      if (isProd && process.env['ENABLE_SOURCE_DOWNLOAD'] !== 'true') {
        res.status(403).json({ error: 'Source package download is disabled in production' });
        return;
      }
      const zipPath = resolveAppAsset('public', 'downloads', 'vivamus-attendance-source.zip');
      if (!fs.existsSync(zipPath)) {
        res.status(404).json({ error: 'Source package not generated yet' });
        return;
      }
      res.download(zipPath, 'vivamus-attendance-source.zip');
    },
  );

  app.use('/api', authAndSetupRouter);
  app.use('/api', workforceRouter);
  app.use('/api', hrWorkflowsRouter);

  if (isProd) {
    const distDir = process.env['VIVAMUS_DIST_DIR'] || resolveAppAsset('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Global safe error handler — never expose internal stack traces or secrets
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const isJsonSyntaxErr =
      err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
    const status = isJsonSyntaxErr ? 400 : 500;
    const message = isJsonSyntaxErr ? 'Malformed JSON payload' : 'Internal server error';
    logger.error('Unhandled server error', {
      path: req.path,
      method: req.method,
      error: err instanceof Error ? err.message : 'error',
    });
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  return app;
}

const port = Number(process.env['PORT'] || 3000);
const bindHost = process.env['BIND_HOST'] || '0.0.0.0';

if (process.env['VITEST'] !== 'true' && process.env['VIVAMUS_EMBEDDED_DESKTOP'] !== 'true') {
  createApp().then((app) => {
    const certPath = process.env['HTTPS_CERT_PATH']?.trim();
    const keyPath = process.env['HTTPS_KEY_PATH']?.trim();
    const caPath = process.env['HTTPS_CA_PATH']?.trim();
    const useHttps = Boolean(
      certPath && keyPath && fs.existsSync(certPath) && fs.existsSync(keyPath),
    );

    const server = useHttps
      ? https.createServer(
          {
            cert: fs.readFileSync(certPath!),
            key: fs.readFileSync(keyPath!),
            ...(caPath && fs.existsSync(caPath) ? { ca: fs.readFileSync(caPath) } : {}),
          },
          app,
        )
      : http.createServer(app);

    server.listen(port, bindHost, () => {
      const protocol = useHttps ? 'https' : 'http';
      logger.info('Vivamus Attendance central server started', {
        protocol,
        bindHost,
        port,
        lanPublicUrl: process.env['LAN_PUBLIC_URL'] || null,
      });
      console.log(`Vivamus Attendance server listening on ${protocol}://${bindHost}:${port}`);
      startBackupScheduler();
    });

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info('Received shutdown signal, closing Vivamus server cleanly', { signal });
      stopBackupScheduler();
      server.close(async () => {
        await closeDatabaseConnections();
        process.exit(0);
      });
      setTimeout(async () => {
        await closeDatabaseConnections();
        process.exit(1);
      }, 10_000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  });
}
