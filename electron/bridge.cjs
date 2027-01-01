// ToonPro Bridge: 트레이 상주, 기존 IPC 핸들러를 127.0.0.1:19850으로 중계
const { app, Tray, Menu, shell, dialog, ipcMain } = require('electron');
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = 19850, handlers = {};
let progress = null, tray;
// 예전 설치에서 ToonPro.exe가 이 파일을 읽게 된 경우: 연결 도우미가 아니라 메인 창을 엽니다.
const AS_MAIN = require.main === module && require('./role.cjs')(process.execPath, app.isPackaged, 'bridge') === 'main';
if (AS_MAIN) require('./main.cjs');
else {
// 메인 프로그램과 저장 폴더·정품 토큰을 따로 써서, 둘을 함께 켜도 서로 막지 않게 합니다.
process.env.TOONPRO_ROLE = 'bridge';
app.setPath('userData', path.join(app.getPath('appData'), 'toonpro-bridge'));
const register = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) => { handlers[name] = fn; register(name, fn); };

if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => dialog.showMessageBox({ message: `ToonPro Bridge가 이미 실행 중입니다 (포트 ${PORT}).\n작업 표시줄 오른쪽 아래 트레이 아이콘을 확인해 주세요.` }));
app.setAsDefaultProtocolClient('toonpro-bridge');
app.on('window-all-closed', () => {});
require('./engine.cjs');
require('./lora.cjs');
require('./engines.cjs');
require('./batch.cjs');
// PC 프로그램(main.cjs)과 같은 사운드 엔진 모듈: 윈도우 음성으로 9880(사용 중이면 7851) 포트를 엽니다.
const audio = require('./audio.cjs');
const { ORIGIN } = require('./web.cjs');
// 아무 사이트나 PC를 조종하지 못하도록 ToonPro 주소만 허용
const ALLOW = [ORIGIN, 'http://localhost:8080'];

const base = () => path.join(app.getPath('documents'), 'toonpro');
function safe(rel) {
  const p = path.resolve(app.getPath('documents'), rel);
  if (p !== base() && !p.startsWith(base() + path.sep)) throw new Error('허용되지 않은 경로');
  return p;
}
// GitHub 최신 릴리스(v숫자)와 브릿지 버전(1.0.숫자)을 비교해 자가 업데이트
const LATEST = 'https://api.github.com/repos/studiobalgum153/ToonPro/releases/latest';
async function updateInfo() {
  const r = await fetch(LATEST, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const rel = await r.json();
  const asset = rel.assets.find((a) => a.name === 'ToonPro_Bridge.exe');
  const n = Number(rel.tag_name.replace(/^v/, ''));
  return asset && n > Number(app.getVersion().split('.')[2]) ? { version: `1.0.${n}`, asset } : null;
}
let updating = false;
async function updateNow() {
  const info = !updating && (await updateInfo());
  if (!info) return false;
  updating = true;
  try {
    const { asset } = info;
    const data = Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer());
    const hash = 'sha256:' + require('crypto').createHash('sha256').update(data).digest('hex');
    if (data.length !== asset.size || (asset.digest && asset.digest !== hash)) throw new Error('내려받은 파일이 손상되었습니다.');
    const file = path.join(app.getPath('temp'), 'ToonPro_Bridge_update.exe');
    await fs.promises.writeFile(file, data);
    require('child_process').spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 500);
    return true;
  } catch (e) { updating = false; throw e; }
}
const local = {
  updateInfo: async () => (await updateInfo())?.version ?? null,
  updateNow,
  'fs:write': async (rel, data) => { const p = safe(rel); await fs.promises.mkdir(path.dirname(p), { recursive: true }); await fs.promises.writeFile(p + '.tmp', Buffer.from(data.$b, 'base64')); await fs.promises.rename(p + '.tmp', p); },
  'fs:read': async (rel) => ({ $b: (await fs.promises.readFile(safe(rel))).toString('base64') }),
  'fs:open': async (rel) => { const p = safe(rel); fs.mkdirSync(p, { recursive: true }); return shell.openPath(p); },
  progress: () => progress,
  version: () => app.getVersion(),
  deviceId: () => { const os = require('os'); return require('crypto').createHash('sha256').update([os.hostname(), os.cpus()[0]?.model, ...Object.values(os.networkInterfaces()).flat().filter((n) => !n.internal).map((n) => n.mac).sort()].join('|')).digest('hex'); },
};
const revive = (_, v) => (v && typeof v.$b === 'string' ? Buffer.from(v.$b, 'base64') : v);

function serve() {
  http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (!ALLOW.includes(origin)) { res.writeHead(403); return res.end(); }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const { method, args = [] } = JSON.parse(Buffer.concat(chunks).toString() || '{}', revive);
      const event = { sender: { send: (_c, v) => { progress = v; } } };
      const result = method === 'ping' ? 'toonpro-bridge'
        : local[method] ? await local[method](...args)
        : handlers['tp:' + method] ? await handlers['tp:' + method](event, ...args)
        : (() => { throw new Error('알 수 없는 명령'); })();
      res.end(JSON.stringify({ result }));
    } catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }
  }).on('error', (e) => dialog.showErrorBox('ToonPro Bridge', e.message)).listen(PORT, '127.0.0.1');
}

app.whenReady().then(async () => {
  const close = await require('./license.cjs').gate(); // 기존 앱과 같은 라이선스 확인
  if (close === false) return app.quit();
  // 처음 실행하면 윈도우 시작프로그램에 등록합니다. 이후에는 아래 메뉴에서 고른 값을 유지합니다.
  const auto = require('./autostart.cjs')(app);
  const openAtLogin = auto.init();
  tray = new Tray(await app.getFileIcon(process.execPath));
  tray.setToolTip('ToonPro Bridge');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '연결 상태 확인', click: async () => {
      const sound = await audio.ensure();
      dialog.showMessageBox({ message: `브릿지 실행 중 (포트 ${PORT})\n그림 엔진: ${await handlers['tp:status']()}\n사운드 엔진: ${sound.running ? `실행 중 (포트 ${sound.port}${sound.korean ? '' : ', 한국어 음성 없음'})` : sound.note}` });
    } },
    { label: '윈도우 시작 시 자동 실행', type: 'checkbox', checked: openAtLogin, click: (i) => { i.checked = auto.set(i.checked); } },
    { label: '작업 폴더(toonpro) 열기', click: () => local['fs:open']('toonpro') },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]));
  serve();
  updateInfo().then((u) => u && tray.displayBalloon({ title: 'ToonPro Bridge', content: `새 버전 ${u.version}이 있습니다. 웹의 엔진 설치 도우미에서 업데이트하세요.` }), () => {});
  if (typeof close === 'function') close();
});
}
