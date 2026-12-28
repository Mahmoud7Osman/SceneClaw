const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('launcher', {
  onState: (fn) => { ipcRenderer.on('state', (_e, s) => fn(s)); }, ready: () => ipcRenderer.invoke('ready'),
  install: (choice) => ipcRenderer.invoke('install', choice), act: (id) => ipcRenderer.invoke('act', id), link: (url) => ipcRenderer.invoke('link', url),
});
