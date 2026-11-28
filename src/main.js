// BinaryIDE main process: window, menus, file dialogs, auto-updates.
const { app, BrowserWindow, Menu, dialog, ipcMain, clipboard, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

const RELEASES = 'https://github.com/ArthurJClack/binaryide/releases';
const FILTERS = [
  { name: 'LC-3 machine code', extensions: ['bin', 'txt'] },
  { name: 'All files', extensions: ['*'] },
];

let win = null;
let dirty = false;
let startupFile = fileFromArgs(process.argv);

function fileFromArgs(argv) {
  const args = argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith('-'));
  return args.length ? path.resolve(args[args.length - 1]) : null;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const f = fileFromArgs(argv);
    if (f) send('open', f);
  });
}

// macOS: double-clicking a file in Finder
app.on('open-file', (e, f) => {
  e.preventDefault();
  if (win) send('open', f);
  else startupFile = f;
});

function send(cmd, arg) {
  if (win) win.webContents.send('menu', cmd, arg);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    title: 'BinaryIDE',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#13161b',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // links open in the real browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', async (e) => {
    if (!dirty) return;
    e.preventDefault();
    const choice = await askToSave();
    if (choice === 'save') send('save-then-close');
    else if (choice === 'discard') { dirty = false; win.close(); }
  });
  win.on('closed', () => { win = null; });
}

async function askToSave(name) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Save', "Don't save", 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    message: `Save changes to ${name || 'this file'}?`,
    detail: 'Your changes will be lost if you don’t save them.',
  });
  return ['save', 'discard', 'cancel'][response];
}

/* ---------- IPC ---------- */
ipcMain.handle('startup-file', () => { const f = startupFile; startupFile = null; return f; });
ipcMain.on('set-dirty', (_e, d) => { dirty = !!d; if (win) win.setDocumentEdited(dirty); });
ipcMain.on('close-now', () => { dirty = false; if (win) win.close(); });
ipcMain.on('copy', (_e, text) => clipboard.writeText(String(text)));
ipcMain.handle('confirm-discard', (_e, name) => askToSave(name));

ipcMain.handle('open', async (_e, p) => {
  if (!p) {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS });
    if (r.canceled || !r.filePaths.length) return null;
    p = r.filePaths[0];
  }
  try {
    const stat = await fs.stat(p);
    if (stat.size > 2 * 1024 * 1024) return { error: `${path.basename(p)} is over 2 MB, which is too big to be LC-3 machine code.` };
    const text = await fs.readFile(p, 'utf8');
    app.addRecentDocument(p);
    return { path: p, text };
  } catch (err) {
    return { error: `Couldn't open ${path.basename(p)}: ${err.code || err.message}` };
  }
});

async function writeTo(p, text, opts) {
  if (!p) {
    const r = await dialog.showSaveDialog(win, opts);
    if (r.canceled || !r.filePath) return null;
    p = r.filePath;
  }
  try {
    await fs.writeFile(p, text, 'utf8');
    app.addRecentDocument(p);
    return { path: p };
  } catch (err) {
    return { error: `Couldn't save ${path.basename(p)}: ${err.code || err.message}` };
  }
}

ipcMain.handle('save', (_e, { path: p, text, name }) =>
  writeTo(p, text, { defaultPath: name || 'untitled.bin', filters: FILTERS }));

ipcMain.handle('export-bin', (_e, { text, name, near }) =>
  writeTo(null, text, {
    title: 'Export for LC3Tools',
    buttonLabel: 'Export',
    defaultPath: near ? path.join(path.dirname(near), name) : name,
    filters: [{ name: 'LC-3 binary', extensions: ['bin'] }],
  }));

/* ---------- menu ---------- */
function buildMenu() {
  const mac = process.platform === 'darwin';
  const item = (label, cmd, accelerator) => ({ label, accelerator, click: () => send(cmd) });
  const template = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        item('New', 'new', 'CmdOrCtrl+N'),
        item('Open…', 'open', 'CmdOrCtrl+O'),
        ...(mac ? [{ role: 'recentDocuments', submenu: [{ role: 'clearRecentDocuments' }] }] : []),
        { type: 'separator' },
        item('Save', 'save', 'CmdOrCtrl+S'),
        item('Save As…', 'save-as', 'CmdOrCtrl+Shift+S'),
        item('Export .bin for LC3Tools…', 'export', 'CmdOrCtrl+E'),
        { type: 'separator' },
        item('Open Example Program', 'sample'),
        { type: 'separator' },
        mac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' },
        item('Copy Program as Binary', 'copy-bin', 'CmdOrCtrl+Shift+C'),
        item('Copy Program with Comments', 'copy-ann'),
        item('Copy Program as Hex', 'copy-hex'),
        { type: 'separator' },
        item('Segment All Lines', 'segment', 'CmdOrCtrl+Shift+F'),
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
        { type: 'separator' }, { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for Updates…', click: () => updater.check(true) },
        { label: 'Release Notes', click: () => shell.openExternal(RELEASES) },
        { type: 'separator' },
        { label: `BinaryIDE ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- auto-update ---------- */
const updater = (() => {
  let au = null;
  let manual = false;
  let ready = null;

  function init() {
    if (!app.isPackaged) return; // dev runs never update
    ({ autoUpdater: au } = require('electron-updater'));
    au.autoDownload = true;
    au.autoInstallOnAppQuit = true;
    au.on('update-available', (i) => {
      if (manual) info(`Downloading BinaryIDE ${i.version}…`, 'It installs when you restart the app.');
      manual = false;
    });
    au.on('update-not-available', () => {
      if (manual) info('You’re up to date.', `BinaryIDE ${app.getVersion()} is the newest version.`);
      manual = false;
    });
    au.on('update-downloaded', (i) => {
      ready = i.version;
      if (win) win.webContents.send('update', { state: 'downloaded', version: i.version });
    });
    au.on('error', (err) => {
      if (!manual) return; // stay quiet on background checks (offline, etc.)
      manual = false;
      dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Couldn’t check for updates.',
        detail: `${err.message || err}\n\nYou can always grab the newest installer from the Releases page.`,
        buttons: ['Open Releases', 'OK'],
      }).then(({ response }) => { if (response === 0) shell.openExternal(RELEASES); });
    });
    setTimeout(() => check(false), 3000);
    setInterval(() => check(false), 4 * 60 * 60 * 1000);
  }

  function check(isManual) {
    if (!au) {
      if (isManual) info('Updates are off in development builds.', 'Install BinaryIDE from the Releases page to get automatic updates.');
      return;
    }
    if (ready && isManual) {
      win.webContents.send('update', { state: 'downloaded', version: ready });
      return;
    }
    manual = isManual;
    au.checkForUpdates().catch(() => {});
  }

  function info(message, detail) {
    dialog.showMessageBox(win, { type: 'info', message, detail, buttons: ['OK'] });
  }

  ipcMain.on('install-update', () => {
    if (!au) return;
    dirty = false;
    setImmediate(() => au.quitAndInstall(false, true));
  });

  return { init, check };
})();

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  updater.init();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
