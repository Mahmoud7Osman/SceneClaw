const { contextBridge, ipcRenderer } = require('electron'); const ask = (name) => (v) => ipcRenderer.invoke(`claude:${name}`, v);
contextBridge.exposeInMainWorld('claude', { onState: (fn) => { ipcRenderer.on('claude', (_e, s) => fn(s)); }, ready: ask('ready'), start: ask('start'), code: ask('code'), again: ask('again'), close: ask('close') });
