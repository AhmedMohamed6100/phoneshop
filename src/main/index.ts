import { app, BrowserWindow, ipcMain, dialog, shell, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { initDatabase, dbFilePath } from './db';
import { seedDatabase } from './seed';
import { registerIpc } from './ipc';
import { maybeRunScheduledBackup } from './services/core';

let mainWindow: BrowserWindow | null = null;
let backupTimer: NodeJS.Timeout | null = null;

function dataDir() {
  const dir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0f172a',
    title: 'نظام إدارة محل الموبايلات',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  Menu.setApplicationMenu(null);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  initDatabase(path.join(dataDir(), 'phoneshop.db'));
  seedDatabase();
  registerIpc();

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    db_path: dbFilePath(),
    data_dir: dataDir(),
    user_data: app.getPath('userData'),
  }));

  ipcMain.handle('app:pickFolder', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('app:openFolder', async (_e, folder: string) => {
    if (folder) await shell.openPath(folder);
    return true;
  });

  createWindow();

  // daily backup check, every minute
  backupTimer = setInterval(() => maybeRunScheduledBackup(), 60_000);
  setTimeout(() => maybeRunScheduledBackup(), 5_000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (backupTimer) clearInterval(backupTimer);
  if (process.platform !== 'darwin') app.quit();
});
