const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('webtoon', {
  exportLayers: layers => ipc.invoke('export', layers),
  importFile: () => ipc.invoke('import'),
  openAi: url => ipc.invoke('open-ai', url),
  comfy: workflow => ipc.invoke('comfy', workflow),
  onAiImage: fn => { const h = (_, url) => fn(url); ipc.on('ai-image', h); return () => ipc.off('ai-image', h); },
});
