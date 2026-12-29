const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('webtoon', {
  onClose: fn => { const h = async () => { try { await fn(); ipc.send('close-ready', true); } catch { ipc.send('close-ready', false); } }; ipc.on('before-close', h); ipc.send('close-guard'); return () => ipc.off('before-close', h); },
  exportLayers: layers => ipc.invoke('export', layers),
  importFile: () => ipc.invoke('import'),
  openAi: url => ipc.invoke('open-ai', url),
  comfy: workflow => ipc.invoke('comfy', workflow),
  onAiImage: fn => { const h = (_, url) => fn(url); ipc.on('ai-image', h); return () => ipc.off('ai-image', h); },
});

contextBridge.exposeInMainWorld('tp', Object.fromEntries(['status', 'openEngine', 'connect', 'items', 'addItem', 'removeItem'].map(n => [n, (...args) => ipc.invoke('tp:' + n, ...args)])));
