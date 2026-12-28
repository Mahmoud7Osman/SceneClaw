const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ask', { question: () => ipcRenderer.invoke('question'), answer: (v) => ipcRenderer.send('answer', v) });
