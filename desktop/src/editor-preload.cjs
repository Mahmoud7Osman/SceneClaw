// The only thing the editor's page gets from the launcher: a prompt() that works
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.executeInMainWorld({ func: (ask) => { window.prompt = (message, value) => ask(message == null ? '' : String(message), value == null ? '' : String(value)); }, args: [(message, value) => ipcRenderer.sendSync('prompt', message, value)] });
