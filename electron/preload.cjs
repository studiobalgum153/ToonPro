require('electron').contextBridge.exposeInMainWorld('tpGate', (m, ...a) => (['gateStates', 'engineRedeem'].includes(m) ? require('electron').ipcRenderer.invoke('tp:' + m, ...a) : Promise.reject(new Error('허용되지 않은 명령'))));
const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('webtoon', {
  onClose: fn => { const h = async () => { try { await fn(); ipc.send('close-ready', true); } catch { ipc.send('close-ready', false); } }; ipc.on('before-close', h); ipc.send('close-guard'); return () => ipc.off('before-close', h); },
  exportLayers: layers => ipc.invoke('export', layers),
  importFile: () => ipc.invoke('import'),
  bridge: (url, pack) => ipc.invoke('bridge', url, pack),
  openAi: url => ipc.invoke('open-ai', url),
  comfy: workflow => ipc.invoke('comfy', workflow),
  onAiImage: fn => { const h = (_, url) => fn(url); ipc.on('ai-image', h); return () => ipc.off('ai-image', h); },
});

contextBridge.exposeInMainWorld('tp', Object.fromEntries(['status', 'openEngine', 'connect', 'items', 'addItem', 'removeItem', 'generate', 'install', 'profile', 'rules', 'importItems', 'restart', 'diagnose', 'enable'].map(n => [n, (...args) => ipc.invoke('tp:' + n, ...args)])));
contextBridge.exposeInMainWorld('tpProgress', fn => { const h = (_, v) => fn(v); ipc.on('tp:progress', h); return () => ipc.off('tp:progress', h); });

contextBridge.exposeInMainWorld('tpAdmin', { open: (password) => ipc.invoke('tp:admin-open', password), notice: () => ipc.invoke('tp:notice') });
contextBridge.exposeInMainWorld('tpDevice', () => ipc.invoke('tp:device-code'));
