// The only bridge between the page and Electron. Keep it small.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  startupFile: () => ipcRenderer.invoke('startup-file'),
  open: (path) => ipcRenderer.invoke('open', path),
  save: (opts) => ipcRenderer.invoke('save', opts),
  exportBin: (opts) => ipcRenderer.invoke('export-bin', opts),
  confirmDiscard: (name) => ipcRenderer.invoke('confirm-discard', name),
  setDirty: (d) => ipcRenderer.send('set-dirty', d),
  closeNow: () => ipcRenderer.send('close-now'),
  copy: (text) => ipcRenderer.send('copy', text),
  pathForFile: (file) => webUtils.getPathForFile(file),
  installUpdate: () => ipcRenderer.send('install-update'),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd, arg) => cb(cmd, arg)),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, u) => cb(u)),
});
