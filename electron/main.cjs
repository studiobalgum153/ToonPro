const { app, BrowserWindow, ipcMain, dialog, session } = require('electron');
const path = require('path'), fs = require('fs/promises'), { execFile } = require('child_process');
const EXT = ['psd','psb','ora','tif','tiff','png','jpg','jpeg','webp','bmp'];
// 화면은 웹 서버(개발: npm run dev → http://localhost:8080)에서 불러옵니다.
// 다른 주소(예: 배포한 주소)를 쓰려면 WEBTOON_URL 환경 변수를 지정하세요.
const APP_URL = process.env.WEBTOON_URL || 'http://localhost:8080';
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const py = args => new Promise((ok, no) => execFile(PYTHON,
  [path.join(__dirname, '../python/formats.py'), ...args], (e, _, err) => e ? no(new Error(err || e.message)) : ok()));
const temp = () => fs.mkdtemp(path.join(app.getPath('temp'), 'webtoon-'));
const safe = name => String(name).replace(/[\\/:*?"<>|]/g, '-');

app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1500, height: 900,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, webviewTag: true } });
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true;
    if (!params.src.startsWith('https://')) e.preventDefault();
  });
  const ai = session.fromPartition('persist:ai');
  ai.setPermissionRequestHandler((_, __, cb) => cb(false));
  ai.on('will-download', async (_, item) => {
    if (!item.getMimeType().startsWith('image/')) return;
    const file = path.join(app.getPath('temp'), Date.now() + '-' + path.basename(item.getFilename()));
    item.setSavePath(file);
    item.once('done', async (_, state) => {
      if (state === 'completed') win.webContents.send('ai-image', `data:${item.getMimeType()};base64,` + (await fs.readFile(file)).toString('base64'));
    });
  });
  win.loadURL(APP_URL).catch(() => dialog.showErrorBox('ToonPro',
    `${APP_URL} 에 연결하지 못했습니다.\n먼저 프로젝트 폴더에서 "npm run dev" 를 실행하거나, electron 폴더에서 "npm run dev" 로 함께 실행하세요.`));
});

// 창을 닫기 전에 화면 쪽 저장이 끝나기를 기다립니다.
ipcMain.on('close-guard', e => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w.guarded) return;
  w.guarded = true;
  w.on('close', ev => { ev.preventDefault(); w.webContents.send('before-close'); });
});
ipcMain.on('close-ready', async (e, ok) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (!ok) {
    const { response } = await dialog.showMessageBox(w, { message: '저장하지 못했습니다. 그래도 종료할까요?', buttons: ['취소', '종료'], cancelId: 0 });
    if (response !== 1) return;
  }
  w.destroy();
});

ipcMain.handle('export', async (_, layers) => { // [{name, data: dataURL}] 아래→위
  const { filePath } = await dialog.showSaveDialog({ defaultPath: '원고.ora', filters: [{ name: '이미지', extensions: EXT.filter(x => !x.startsWith('ps')) }] });
  if (!filePath) return;
  const dir = await temp();
  await Promise.all(layers.map((l, i) => fs.writeFile(path.join(dir, `${i}_${safe(l.name)}.png`), Buffer.from(l.data.split(',')[1], 'base64'))));
  await py(['export', filePath, dir]);
});
ipcMain.handle('import', async () => {
  const { filePaths } = await dialog.showOpenDialog({ filters: [{ name: '이미지', extensions: EXT }] });
  if (!filePaths || !filePaths.length) return [];
  const dir = await temp();
  await py(['import', filePaths[0], dir]);
  const names = (await fs.readdir(dir)).sort((a, b) => parseInt(a) - parseInt(b));
  return Promise.all(names.map(async n => ({ name: n.replace(/^\d+_|\.png$/g, ''), data: 'data:image/png;base64,' + (await fs.readFile(path.join(dir, n))).toString('base64') })));
});
ipcMain.handle('comfy', async (_, workflow) => { // ComfyUI API 형식의 workflow
  const r = await fetch('http://127.0.0.1:8188/prompt', { method: 'POST', body: JSON.stringify({ prompt: workflow }) });
  if (!r.ok) throw new Error('ComfyUI ' + r.status);
  return r.json();
});
app.on('window-all-closed', () => app.quit());

ipcMain.handle('open-ai', async (_, url) => {
  const allowed = ['https://chatgpt.com', 'https://claude.ai', 'https://www.midjourney.com'];
  if (!allowed.includes(url)) throw new Error('허용되지 않은 AI 주소입니다.');
  const aiWin = new BrowserWindow({ width: 1100, height: 800, webPreferences: {
    partition: 'persist:ai', contextIsolation: true, sandbox: true, nodeIntegration: false
  } });
  aiWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await aiWin.loadURL(url);
});
