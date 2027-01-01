const { app, BrowserWindow, ipcMain, dialog, session, Menu } = require('electron');
Menu.setApplicationMenu(null); // 기본 메뉴바(Edit, View, Window) 숨김
const path = require('path'), fs = require('fs/promises'), { execFile } = require('child_process');
const web = require('./web.cjs');
const DEV = process.argv.includes('--dev');
// 예전 설치에서 연결 도우미 실행 파일이 이 프로그램 파일을 읽게 된 경우: 연결 도우미로 실행합니다.
const AS_BRIDGE = require('./role.cjs')(process.execPath, app.isPackaged, 'main') === 'bridge';
// 이미 켜져 있으면 새로 띄우지 않고 기존 창을 앞으로 가져옵니다.
const focusMain = () => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
  if (!w) return;
  if (w.isMinimized()) w.restore();
  w.show(); w.focus();
};
const first = AS_BRIDGE ? Promise.resolve(false) : require('./single.cjs')('toonpro-studio-main', focusMain);
if (AS_BRIDGE) require('./bridge.cjs');
else first.then((ok) => {
  if (!ok) return app.exit(0);
  // 엔진은 첫 번째로 켜진 프로그램만 다룹니다(두 번 켜도 엔진이 두 번 실행되지 않습니다).
  require('./engine.cjs');
  require('./admin.cjs');
  require('./audio.cjs');
});
const EXT = ['psd','psb','ora','tif','tiff','png','jpg','jpeg','webp','bmp'];
// 화면은 웹 서버(개발: npm run dev → http://localhost:8080)에서 불러옵니다.
// 다른 주소(예: 배포한 주소)를 쓰려면 WEBTOON_URL 환경 변수를 지정하세요.
const APP_URL = process.env.WEBTOON_URL || 'http://localhost:8080';
// 다른 PC에 Python이 없어도 되도록, 그림 엔진에 들어 있는 Python을 먼저 씁니다.
const ROOT = process.env.TOONPRO_HOME || (app.isPackaged ? 'C:\\ToonPro' : path.join(__dirname, '..', '..', 'ToonPro_data'));
const bundled = path.join(ROOT, 'engine', 'python_embeded', 'python.exe');
const PYTHON = process.env.PYTHON || (require('fs').existsSync(bundled) ? bundled : process.platform === 'win32' ? 'python' : 'python3');
const py = args => new Promise((ok, no) => execFile(PYTHON,
  [path.join(web.RES, 'python', 'formats.py'), ...args], (e, _, err) => e ? no(new Error(err || e.message)) : ok()));
const temp = () => fs.mkdtemp(path.join(app.getPath('temp'), 'webtoon-'));
const safe = name => String(name).replace(/[\\/:*?"<>|]/g, '-');

app.whenReady().then(async () => {
  if (!(await first)) return;
  const closeGate = await require('./license.cjs').gate();
  if (!closeGate) return;
  require('./heartbeat.cjs').start();
  const win = new BrowserWindow({ width: 1500, height: 900,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, webviewTag: true } });
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true;
    if (!params.src.startsWith('https://')) e.preventDefault();
  });
  // 설정창(독립 새 창)은 본 창 소유로 열어, 뒤로 숨지 않으면서 창 밖으로 옮길 수 있게 합니다.
  win.webContents.setWindowOpenHandler(({ frameName }) => frameName.startsWith('tp-float')
    ? { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, backgroundColor: '#1e2026' } }
    : { action: 'allow' });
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
  win.webContents.on('will-navigate', (e, to) => { if (new URL(to).origin !== new URL(DEV ? APP_URL : web.ORIGIN).origin) e.preventDefault(); });
  win.webContents.on('preload-error', (_, file, error) => dialog.showErrorBox('ToonPro 연결 파일 오류', `${file}\n${error.message}`));
  closeGate();
  if (!DEV) web.serve();
  win.loadURL(DEV ? APP_URL : web.ORIGIN).catch(() => dialog.showErrorBox('ToonPro',
    `${APP_URL} 에 연결하지 못했습니다.\n먼저 프로젝트 폴더에서 "npm run dev" 를 실행하거나, electron 폴더에서 "npm run dev" 로 함께 실행하세요.`));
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
app.on('window-all-closed', () => { if (!AS_BRIDGE) app.quit(); });

ipcMain.handle('open-ai', async (_, url) => {
  const allowed = ['https://chatgpt.com', 'https://claude.ai', 'https://www.midjourney.com'];
  if (!allowed.includes(url)) throw new Error('허용되지 않은 AI 주소입니다.');
  const aiWin = new BrowserWindow({ width: 1100, height: 800, webPreferences: {
    partition: 'persist:ai', contextIsolation: true, sandbox: true, nodeIntegration: false
  } });
  aiWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await aiWin.loadURL(url);
});

// 설치된 PC 프로그램은 새 버전을 자동으로 받아, 다음에 종료할 때 설치합니다.
{
  const { app: toonApp } = require('electron');
  if (toonApp.isPackaged) toonApp.whenReady().then(async () => {
    if (!(await first)) return;
    const { autoUpdater } = require('electron-updater');
    autoUpdater.on('error', (e) => console.error('업데이트 확인 실패:', e.message));
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  });
}

// 웹 AI 브릿지: 구독 중인 웹 AI 창을 띄우고 이미지·지시문을 입력창에 붙여넣습니다. 전송은 사용자가 직접 합니다.
const bridgeWins = new Map();
const BRIDGE = ['https://chatgpt.com', 'https://claude.ai', 'https://www.midjourney.com', 'https://gemini.google.com'];
ipcMain.handle('bridge', async (_, url, pack) => {
  if (!BRIDGE.includes(url)) throw new Error('허용되지 않은 AI 주소입니다.');
  const { clipboard, nativeImage } = require('electron');
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let w = bridgeWins.get(url);
  if (!w || w.isDestroyed()) {
    w = new BrowserWindow({ width: 1100, height: 850, autoHideMenuBar: true, webPreferences: { partition: 'persist:ai', contextIsolation: true, sandbox: true, nodeIntegration: false } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    bridgeWins.set(url, w);
    await w.loadURL(url);
    await wait(2500);
  }
  w.show(); w.focus();
  const ready = new URL(w.webContents.getURL()).origin === url && await w.webContents.executeJavaScript(
    "(()=>{const e=document.querySelector('#prompt-textarea,[contenteditable=true],textarea');e&&e.focus();return !!e})()");
  if (ready) for (const data of pack.images) { clipboard.writeImage(nativeImage.createFromDataURL(data)); w.webContents.paste(); await wait(1200); }
  clipboard.writeText(pack.text);
  if (ready) w.webContents.paste();
  return ready;
});

// 설치 도우미·등록 창(tp-float-*)은 항상 맨 앞에 띄웁니다.
require('electron').app.on('web-contents-created', (_e, contents) => contents.on('did-create-window', (win, details) => {
  if (details.frameName.startsWith('tp-float-')) { win.setAlwaysOnTop(true, 'floating'); win.focus(); }
}));
