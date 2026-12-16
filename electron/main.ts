/**
 * Vivamus Attendance — Electron Main Process (Windows 10/11 x64)
 * Supports:
 * 1) Standalone Offline Mode (bundled Express + local SQLite in AppData, no internet or external DB required)
 * 2) Central Server Mode (when VIVAMUS_SERVER_URL points to a LAN/Cloud PostgreSQL server)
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

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let embeddedServer: http.Server | null = null;
let isQuitting = false;

async function startStandaloneBackendIfNeeded(): Promise<string> {
  const remoteUrl = process.env['VIVAMUS_SERVER_URL']?.trim();
  if (remoteUrl) {
    return remoteUrl;
  }

  if (!app.isPackaged && process.env['VIVAMUS_EMBEDDED_DESKTOP'] !== 'true') {
    return 'http://localhost:3000';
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
    createApp: () => Promise<{ listen: (port: number, host: string, cb: () => void) => http.Server }>;
  };
  const expressApp = await serverModule.createApp();

  return await new Promise<string>((resolve, reject) => {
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

  mainWindow.loadURL(targetUrl);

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

    const targetUrl = await startStandaloneBackendIfNeeded();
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
