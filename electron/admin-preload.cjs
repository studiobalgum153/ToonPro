const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('admin', { config: () => ipc.invoke('tp:admin-config'), checkUrl: (u) => ipc.invoke('tp:check-url', u) });
