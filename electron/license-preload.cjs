const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('lic', Object.fromEntries(['info', 'activate', 'demo'].map((n) => [n, (...a) => ipc.invoke('lic:' + n, ...a)])));
