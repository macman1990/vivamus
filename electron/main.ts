/**
 * Vivamus Attendance — Electron Main Process (Windows 10/11 x64)
 * Supports:
 * 1) Standalone Offline Mode (bundled Express + local SQLite in AppData, no internet or external DB required)
 * 2) Central LAN Client Mode (persisted userData server-config.json or VIVAMUS_SERVER_URL)
 */
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, Tray } from 'electron';
import {
  enqueueOfflinePunchLocal,
  getPendingLocalPunches,
  initLocalSqliteQueue,
  markLocalPunchesSynced,
} from './sqliteCache.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface DesktopServerConfig {
  mode: 'STANDALONE' | 'LAN_CLIENT';
  serverUrl: string;
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let embeddedServer: http.Server | null = null;
let standaloneBaseUrl: string | null = null;
let isQuitting = false;

function getServerConfigPath(): string {
  return path.join(app.getPath('userData'), 'server-config.json');
}

function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must use http:// or https://');
  }
  return parsed.origin;
}

function readServerConfig(): DesktopServerConfig {
  const envUrl = process.env['VIVAMUS_SERVER_URL']?.trim();
  if (envUrl) {
    try {
      return { mode: 'LAN_CLIENT', serverUrl: normalizeServerUrl(envUrl) };
    } catch {
      // Ignore invalid env URL
    }
  }

  try {
    const cfgPath = getServerConfigPath();
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<DesktopServerConfig>;
      if (parsed.mode === 'LAN_CLIENT' && parsed.serverUrl) {
        return {
          mode: 'LAN_CLIENT',
          serverUrl: normalizeServerUrl(parsed.serverUrl),
        };
      }
    }
  } catch {
    // Fallback to standalone mode
  }

  return { mode: 'STANDALONE', serverUrl: '' };
}

function writeServerConfig(next: DesktopServerConfig): DesktopServerConfig {
  const clean: DesktopServerConfig =
    next.mode === 'LAN_CLIENT'
      ? { mode: 'LAN_CLIENT', serverUrl: normalizeServerUrl(next.serverUrl) }
      : { mode: 'STANDALONE', serverUrl: '' };
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getServerConfigPath(), JSON.stringify(clean, null, 2), 'utf8');
  return clean;
}

async function testServerHealth(urlStr: string): Promise<{
  ok: boolean;
  status?: number;
  engine?: string;
  httpsEnabled?: boolean;
  error?: string;
}> {
  try {
    const base = normalizeServerUrl(urlStr);
    const res = await fetch(`${base}/api/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Server responded with HTTP ${res.status}` };
    }
    const payload = (await res.json()) as {
      status?: string;
      databaseEngine?: string;
      httpsEnabled?: boolean;
    };
    return {
      ok: payload.status === 'ok',
      status: res.status,
      engine: payload.databaseEngine,
      httpsEnabled: payload.httpsEnabled,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Central LAN Server',
    };
  }
}

async function ensureStandaloneUrl(): Promise<string> {
  if (standaloneBaseUrl) return standaloneBaseUrl;

  if (!app.isPackaged && process.env['VIVAMUS_EMBEDDED_DESKTOP'] !== 'true') {
    standaloneBaseUrl = 'http://localhost:3000';
    return standaloneBaseUrl;
  }

  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'vivamus-attendance.db');
  const appRoot = app.getAppPath();

  process.env['NODE_ENV'] = 'production';
  process.env['VIVAMUS_EMBEDDED_DESKTOP'] = 'true';
  if (!process.env['SQL_HOST']) {
    process.env['DB_MODE'] = 'sqlite';
  }
  process.env['SQLITE_DB_PATH'] = process.env['SQLITE_DB_PATH'] || dbPath;
  process.env['VIVAMUS_DIST_DIR'] = process.env['VIVAMUS_DIST_DIR'] || path.join(appRoot, 'dist');

  const bundledServerCandidates = [
    path.join(__dirname, 'server.mjs'),
    path.join(appRoot, 'electron-dist', 'server.mjs'),
    path.join(appRoot, 'server.mjs'),
  ];
  const serverEntry = bundledServerCandidates.find((p) => fs.existsSync(p));
  if (!serverEntry) {
    throw new Error(`Embedded backend bundle not found. Checked: ${bundledServerCandidates.join(', ')}`);
  }

  const serverModule = (await import(pathToFileURL(serverEntry).href)) as {
    createApp: (options?: {
      embeddedDesktop?: boolean;
    }) => Promise<{ listen: (port: number, host: string, cb: () => void) => http.Server }>;
  };
  const expressApp = await serverModule.createApp({ embeddedDesktop: true });

  standaloneBaseUrl = await new Promise<string>((resolve, reject) => {
    const server = expressApp.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local Vivamus Attendance server port'));
        return;
      }
      embeddedServer = server;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
    server.on('error', reject);
  });
  return standaloneBaseUrl;
}

async function resolveTargetUrl(): Promise<string> {
  const cfg = readServerConfig();
  if (cfg.mode === 'LAN_CLIENT' && cfg.serverUrl) {
    return cfg.serverUrl;
  }
  return await ensureStandaloneUrl();
}

function writeAndLoadRecoveryPage(win: BrowserWindow, failedUrl: string, errorDesc: string): void {
  const recoveryPath = path.join(app.getPath('userData'), 'lan-connect-recovery.html');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Vivamus Attendance — Server Connection</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .card { max-width: 520px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 28px; box-sizing: border-box; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0 0 16px; }
    .err { background: #450a0a; border: 1px solid #991b1b; color: #fecaca; padding: 10px 12px; border-radius: 8px; font-size: 12px; margin-bottom: 16px; word-break: break-word; }
    label { display: block; font-size: 12px; color: #cbd5e1; margin-bottom: 6px; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-family: monospace; font-size: 13px; margin-bottom: 12px; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; }
    button { padding: 10px 14px; border-radius: 8px; border: none; font-size: 12px; font-weight: 600; cursor: pointer; }
    .primary { background: #2563eb; color: #fff; }
    .secondary { background: #334155; color: #f8fafc; }
    .ghost { background: transparent; border: 1px solid #475569; color: #cbd5e1; }
    #status { font-size: 12px; margin-top: 12px; color: #93c5fd; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Central Server Unreachable</h1>
    <p>Vivamus Attendance could not connect to the configured Central LAN Server. Check your LAN cable/Wi-Fi, server power, firewall port, or HTTPS certificate trust.</p>
    <div class="err" id="errBox"></div>
    <label for="srvUrl">Central Server URL</label>
    <input id="srvUrl" type="url" placeholder="https://192.168.1.50:3000" />
    <div class="row">
      <button class="primary" id="btnSaveConnect">Test &amp; Connect</button>
      <button class="secondary" id="btnRetry">Retry Current URL</button>
      <button class="ghost" id="btnStandalone">Use Local Standalone Mode</button>
    </div>
    <div id="status"></div>
  </div>
  <script>
    const errBox = document.getElementById('errBox');
    const urlInput = document.getElementById('srvUrl');
    const status = document.getElementById('status');
    errBox.textContent = ${JSON.stringify(`${failedUrl} — ${errorDesc}`)};
    urlInput.value = ${JSON.stringify(failedUrl)};

    document.getElementById('btnRetry').addEventListener('click', async () => {
      status.textContent = 'Testing connection...';
      const res = await window.vivamusDesktop.testServerConnection(urlInput.value);
      if (res.ok) {
        await window.vivamusDesktop.setServerConfig({ mode: 'LAN_CLIENT', serverUrl: urlInput.value });
      } else {
        status.textContent = 'Still unreachable: ' + (res.error || 'Unknown error');
      }
    });

    document.getElementById('btnSaveConnect').addEventListener('click', async () => {
      status.textContent = 'Testing server health...';
      const res = await window.vivamusDesktop.testServerConnection(urlInput.value);
      if (!res.ok) {
        status.textContent = 'Connection check failed: ' + (res.error || 'Unreachable');
        return;
      }
      await window.vivamusDesktop.setServerConfig({ mode: 'LAN_CLIENT', serverUrl: urlInput.value });
    });

    document.getElementById('btnStandalone').addEventListener('click', async () => {
      status.textContent = 'Starting local standalone database...';
      await window.vivamusDesktop.setServerConfig({ mode: 'STANDALONE', serverUrl: '' });
    });
  </script>
</body>
</html>`;
  fs.writeFileSync(recoveryPath, html, 'utf8');
  void win.loadFile(recoveryPath);
}

function resolvePreloadPath(): string {
  const candidates = [
    path.join(__dirname, 'preload.cjs'),
    path.join(__dirname, 'preload.js'),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]!;
}

function createMainWindow(targetUrl: string) {
  const iconCandidates = [
    path.join(__dirname, '../electron/assets/icon.ico'),
    path.join(app.getAppPath(), 'electron/assets/icon.ico'),
    path.join(__dirname, '../electron/assets/icon.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Vivamus Attendance',
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: resolvePreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (mainWindow && validatedURL.startsWith('http')) {
      writeAndLoadRecoveryPage(mainWindow, validatedURL, `${errorDescription} (${errorCode})`);
    }
  });

  void mainWindow.loadURL(targetUrl);

  mainWindow.on('close', (event) => {
    if (!isQuitting && process.platform === 'win32' && tray !== null) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function setupSystemTray() {
  const iconCandidates = [
    path.join(__dirname, '../electron/assets/icon.ico'),
    path.join(app.getAppPath(), 'electron/assets/icon.ico'),
    path.join(__dirname, '../electron/assets/icon.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));
  if (!iconPath) return;

  tray = new Tray(iconPath);
  tray.setToolTip('Vivamus Attendance');
  const menu = Menu.buildFromTemplate([
    { label: 'Open Vivamus Attendance', click: () => mainWindow?.show() },
    {
      label: 'Configure Central Server Connection',
      click: () => {
        if (mainWindow) {
          const cfg = readServerConfig();
          writeAndLoadRecoveryPage(mainWindow, cfg.serverUrl || 'https://192.168.1.50:3000', 'Manual server connection configuration');
          mainWindow.show();
        }
      },
    },
    {
      label: 'Start on Windows Login',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => mainWindow?.show());
}

app.whenReady()
  .then(async () => {
    const cacheDbPath = path.join(app.getPath('userData'), 'vivamus-offline-cache.db');
    initLocalSqliteQueue(cacheDbPath);

    ipcMain.handle('offline:enqueue', (_e, tx) => enqueueOfflinePunchLocal(tx));
    ipcMain.handle('offline:list', () => getPendingLocalPunches());
    ipcMain.handle('offline:markSynced', (_e, ids: string[]) => markLocalPunchesSynced(ids));
    ipcMain.handle('app:version', () => app.getVersion());

    ipcMain.handle('server:getConfig', () => readServerConfig());
    ipcMain.handle('server:testConnection', (_e, urlStr: string) => testServerHealth(urlStr));
    ipcMain.handle('server:setConfig', async (_e, next: DesktopServerConfig) => {
      const saved = writeServerConfig(next);
      if (saved.mode === 'LAN_CLIENT' && embeddedServer) {
        embeddedServer.close();
        embeddedServer = null;
        standaloneBaseUrl = null;
      }
      const nextUrl = await resolveTargetUrl();
      if (mainWindow) {
        await mainWindow.loadURL(nextUrl);
      }
      return { config: saved, targetUrl: nextUrl };
    });

    const targetUrl = await resolveTargetUrl();
    try {
      setupSystemTray();
    } catch {
      tray = null;
    }
    createMainWindow(targetUrl);
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.stack || error.message : String(error);
    dialog.showErrorBox('Vivamus Attendance Startup Error', message);
    isQuitting = true;
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && tray === null) {
    isQuitting = true;
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (embeddedServer) {
    embeddedServer.close();
    embeddedServer = null;
  }
});
