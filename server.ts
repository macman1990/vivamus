import fs from 'node:fs';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { authAndSetupRouter } from './src/server/routes/authAndSetup.ts';
import { workforceRouter } from './src/server/routes/workforce.ts';
import { hrWorkflowsRouter } from './src/server/routes/hrWorkflows.ts';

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

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/downloads/source-zip', (_req, res) => {
    const zipPath = resolveAppAsset('public', 'downloads', 'vivamus-attendance-source.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Source package not generated yet' });
      return;
    }
    res.download(zipPath, 'vivamus-attendance-source.zip');
  });

  app.use('/api', authAndSetupRouter);
  app.use('/api', workforceRouter);
  app.use('/api', hrWorkflowsRouter);

  const isProd = process.env['NODE_ENV'] === 'production';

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

  return app;
}

const port = Number(process.env['PORT'] || 3000);
if (process.env['VITEST'] !== 'true' && process.env['VIVAMUS_EMBEDDED_DESKTOP'] !== 'true') {
  createApp().then((app) => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Vivamus Attendance server listening on http://0.0.0.0:${port}`);
    });
  });
}
