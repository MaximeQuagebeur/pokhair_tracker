import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  cloudStatus,
  configureCloud,
  disconnectCloud,
  pushToCloud,
  readAnnotationChanges,
  sanitizePayload,
  toAnnotationKind,
  toCursor,
} from './cloud';

const isDev = process.env.ELECTRON_DEV === '1';
const DEV_URL = 'http://localhost:3000/dashboard/';
const APP_SCHEME = 'app';
const APP_URL = `${APP_SCHEME}://local/dashboard/`;
const OUT_DIR = path.join(__dirname, '..', 'out');

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

type Room = 'winamax' | 'betclic';

let mainWindow: BrowserWindow | null = null;
const roots = new Map<Room, string>();
const watchers = new Map<Room, fs.FSWatcher>();

function toRoom(value: unknown): Room {
  if (value === 'winamax' || value === 'betclic') return value;
  throw new Error(`Room inconnue : ${String(value)}`);
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Serves the Next.js static export, mapping `/dashboard/` to `out/dashboard/index.html`. */
function registerAppProtocol() {
  protocol.handle(APP_SCHEME, async (request) => {
    const { pathname } = new URL(request.url);
    let filePath = path.normalize(path.join(OUT_DIR, decodeURIComponent(pathname)));
    if (filePath !== OUT_DIR && !isInside(OUT_DIR, filePath)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (pathname.endsWith('/')) filePath = path.join(filePath, 'index.html');
    else if (!path.extname(filePath)) filePath = path.join(filePath, 'index.html');
    if (!fs.existsSync(filePath)) filePath = path.join(OUT_DIR, '404.html');
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

function defaultWinamaxDir(): string | undefined {
  const candidates = [
    path.join(app.getPath('appData'), 'winamax', 'documents', 'accounts'),
    path.join(app.getPath('home'), 'Library', 'Application Support', 'winamax', 'documents', 'accounts'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

/** Windows reports stale size/mtime for files kept open by Winamax unless queried through a handle. */
async function freshStat(file: string): Promise<fs.Stats> {
  try {
    const handle = await fs.promises.open(file, 'r');
    try {
      return await handle.stat();
    } finally {
      await handle.close();
    }
  } catch {
    return fs.promises.stat(file);
  }
}

async function listTxtFiles(dir: string, acc: { path: string; size: number; mtimeMs: number }[] = []) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await listTxtFiles(full, acc);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.txt')) {
      const stat = await freshStat(full);
      acc.push({ path: full, size: stat.size, mtimeMs: stat.mtimeMs });
    }
  }
  return acc;
}

const POLL_INTERVAL_MS = 20_000;
let pollTimer: NodeJS.Timeout | null = null;

function startWatching(room: Room, dir: string) {
  watchers.get(room)?.close();
  watchers.delete(room);
  const notify = () => mainWindow?.webContents.send('folder:changed');
  // fs.watch can miss appends to files held open by the poker client: poll as a fallback (sync is incremental).
  pollTimer ??= setInterval(notify, POLL_INTERVAL_MS);
  let timer: NodeJS.Timeout | null = null;
  try {
    const watcher = fs.watch(dir, { recursive: true }, (_event, filename) => {
      if (filename && !filename.toString().toLowerCase().endsWith('.txt')) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(notify, 1500);
    });
    watchers.set(room, watcher);
  } catch (err) {
    console.error('Watcher error', err);
  }
}

const FOLDER_DIALOGS: Record<Room, { title: string; message: string; defaultPath?: () => string | undefined }> = {
  winamax: {
    title: "Choisir le dossier d'historique Winamax",
    message: 'Les fichiers ne sont pas affichés : sélectionnez simplement le dossier « history ».',
    defaultPath: defaultWinamaxDir,
  },
  betclic: {
    title: "Choisir le dossier d'historique Betclic",
    message: "Les fichiers ne sont pas affichés : sélectionnez simplement le dossier d'historique des mains.",
  },
};

function registerIpc() {
  ipcMain.handle('folder:select', async (_e, room: unknown) => {
    if (!mainWindow) return null;
    const dialogInfo = FOLDER_DIALOGS[toRoom(room)];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: dialogInfo.title,
      message: dialogInfo.message,
      buttonLabel: 'Sélectionner ce dossier',
      defaultPath: dialogInfo.defaultPath?.(),
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return path.resolve(result.filePaths[0]);
  });

  ipcMain.handle('folder:open', async (_e, dir: string, room: unknown) => {
    const key = toRoom(room);
    const resolved = path.resolve(String(dir));
    const stat = await fs.promises.stat(resolved).catch(() => null);
    if (!stat?.isDirectory()) throw new Error(`Dossier introuvable : ${resolved}`);
    if (roots.get(key) !== resolved || !watchers.has(key)) {
      roots.set(key, resolved);
      startWatching(key, resolved);
    }
    return listTxtFiles(resolved);
  });

  ipcMain.handle('file:read', async (_e, filePath: string) => {
    const resolved = path.resolve(String(filePath));
    if (![...roots.values()].some((root) => isInside(root, resolved))) {
      throw new Error('Accès refusé : fichier hors des dossiers sélectionnés');
    }
    return fs.promises.readFile(resolved, 'utf-8');
  });

  ipcMain.handle('cloud:status', () => cloudStatus());
  ipcMain.handle('cloud:configure', (_e, url: unknown, token: unknown) =>
    configureCloud(String(url ?? '').trim(), String(token ?? '').trim()),
  );
  ipcMain.handle('cloud:disconnect', () => disconnectCloud());
  ipcMain.handle('cloud:push', (_e, payload: unknown) => pushToCloud(sanitizePayload(payload)));
  ipcMain.handle('cloud:changes', (_e, kind: unknown, cursor: unknown) =>
    readAnnotationChanges(toAnnotationKind(kind), toCursor(cursor)),
  );
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#000000' : '#f2f2f7',
    title: 'Pok\'Hair Tracker',
    // macOS: no title bar, the traffic lights sit in the sidebar (Finder, Notes…). The page flags this window
    // through `window.pokhair.platform` to keep their room free and make its top edge draggable.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 22, y: 26 } }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open external links in the OS browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(isDev ? DEV_URL : APP_URL);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  // Packaged builds get their icon from electron-builder; only the dev Dock needs it.
  if (isDev && process.platform === 'darwin') app.dock?.setIcon(path.join(__dirname, '..', 'build', 'icon.png'));
  registerAppProtocol();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  for (const w of watchers.values()) w.close();
  watchers.clear();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  if (process.platform !== 'darwin') app.quit();
});
