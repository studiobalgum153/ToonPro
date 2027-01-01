require('./gate.cjs');
// 로컬 그림 엔진(ComfyUI) 실행·연결과 작품 소스 저장을 담당합니다.
const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// 코드를 새 버전으로 바꿔도 작품과 엔진 연결이 남도록 프로젝트 폴더 '옆'에 저장합니다.
const ROOT = process.env.TOONPRO_HOME || (app.isPackaged ? 'C:\\ToonPro' : path.join(__dirname, '..', '..', 'ToonPro_data'));
const ENGINE = path.join(ROOT, 'engine');
const WORKS = path.join(ROOT, 'works');
const URL_ = 'http://127.0.0.1:8188';
let engine = null;
let writer = null;

// PC에 저장된 CUDA_VISIBLE_DEVICES 설정이 있어도 그림 엔진은 그래픽카드를 볼 수 있게 합니다.
const gpuEnv = () => { const env = { ...process.env }; delete env.CUDA_VISIBLE_DEVICES; return env; };

// 글 엔진(Ollama). 이미 켜져 있거나 설치되어 있지 않으면 아무것도 하지 않습니다.
const OFF = path.join(ROOT, 'engine-off.json');
const offList = () => { try { return JSON.parse(fs.readFileSync(OFF, 'utf8')); } catch { return {}; } };

async function startOllama() {
  if (writer || offList().text) return;
  // 이미 켜진 글 엔진이 ToonPro의 접속을 거절하면(403) 끄고 다시 켭니다.
  const status = await fetch('http://127.0.0.1:11434/api/version', { headers: { Origin: require('./web.cjs').ORIGIN }, signal: AbortSignal.timeout(1500) }).then((r) => r.status, () => 0);
  if (status && status !== 403) return;
  if (status === 403) spawnSync('taskkill', ['/f', '/im', 'ollama app.exe', '/im', 'ollama.exe'], { windowsHide: true });
  const local = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe');
  const env = { ...process.env, OLLAMA_ORIGINS: require('./web.cjs').ORIGIN };
  // 그래픽 메모리 16GB 미만이면 글 엔진은 CPU로 돌려 그림 엔진에 양보합니다.
  if (require('./profile.cjs')().vram < 16) env.CUDA_VISIBLE_DEVICES = '-1';
  const models = path.join(ROOT, 'ollama', 'models');
  if (fs.existsSync(models)) env.OLLAMA_MODELS = models;
  writer = spawn(fs.existsSync(local) ? local : 'ollama', ['serve'], { env, windowsHide: true, stdio: 'ignore' });
  writer.on('exit', () => { writer = null; });
  writer.on('error', () => { writer = null; });
}

const installed = () => ['run_nvidia_gpu.bat', 'python_embeded/python.exe', 'ComfyUI/main.py'].every((f) => fs.existsSync(path.join(ENGINE, f)));
const alive = () => fetch(`${URL_}/system_stats`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);

async function startEngine() {
  const origin = require('./web.cjs').ORIGIN;
  if (offList().image || engine || !installed() || (await alive())) return;
  // bat의 pause와 검은 창을 피하려고 python을 직접 실행합니다.
  const log = fs.openSync(path.join(ROOT, 'engine.log'), 'w');
  engine = spawn(path.join(ENGINE, 'python_embeded', 'python.exe'), ['-s', path.join('ComfyUI', 'main.py'), '--windows-standalone-build', '--disable-auto-launch', '--port', '8188', '--enable-cors-header', origin, ...require('./profile.cjs')().args], { cwd: ENGINE, env: gpuEnv(), windowsHide: true, stdio: ['ignore', log, log] });
  engine.on('exit', () => { engine = null; });
  engine.on('error', () => { engine = null; });
}
function stopEngine() {
  if (engine) spawnSync('taskkill', ['/pid', String(engine.pid), '/T', '/F'], { windowsHide: true });
  engine = null;
  if (writer) spawnSync('taskkill', ['/pid', String(writer.pid), '/T', '/F'], { windowsHide: true });
  writer = null;
}

const safe = (name) => {
  const s = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim();
  if (!s) throw new Error('이름을 확인해 주세요.');
  return s;
};
const library = (work) => path.join(WORKS, safe(work), 'source_style');
const readIndex = (work) => {
  const file = path.join(library(work), 'index.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
};
const writeIndex = (work, list) => {
  const file = path.join(library(work), 'index.json');
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
  fs.renameSync(`${file}.tmp`, file);
};
const listItems = (work) => readIndex(work).map((it) => ({ ...it, thumbs: it.files.map((f) => {
  const img = nativeImage.createFromPath(path.join(library(work), it.folder, f));
  return img.isEmpty() ? '' : img.resize({ width: 160 }).toDataURL();
}) }));

ipcMain.handle('tp:status', async () => {
  if (await alive()) return 'connected';
  if (!installed()) return 'missing';
  return 'preparing';
});
// ON/OFF: ToonPro가 직접 실행한 엔진만 종료합니다.
ipcMain.handle('tp:enable', async (_e, id, on) => {
  if (id !== 'text' && id !== 'image') return;
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(OFF, JSON.stringify({ ...offList(), [id]: !on }));
  if (on) return id === 'text' ? startOllama() : startEngine();
  const proc = id === 'text' ? writer : engine;
  if (proc) spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true });
  if (id === 'text') writer = null; else engine = null;
});
ipcMain.handle('tp:diagnose', () => {
  let log = '';
  try { log = fs.readFileSync(path.join(ROOT, 'engine.log'), 'utf8').trim().split('\n').slice(-3).join(' ').slice(-300); } catch { /* 기록 없음 */ }
  return { installed: installed(), running: !!engine, dir: ENGINE, log };
});
ipcMain.handle('tp:openEngine', () => { fs.mkdirSync(ENGINE, { recursive: true }); return shell.openPath(ENGINE); });
ipcMain.handle('tp:connect', async () => {
  const picked = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), { title: 'ComfyUI_windows_portable 폴더 선택', properties: ['openDirectory'] });
  if (picked.canceled) return '';
  const src = picked.filePaths[0];
  if (!fs.existsSync(path.join(src, 'run_nvidia_gpu.bat'))) throw new Error('run_nvidia_gpu.bat이 있는 폴더를 골라 주세요.');
  const { response } = await dialog.showMessageBox(BrowserWindow.getFocusedWindow(), { message: '어떻게 가져올까요?', detail: '연결: 바로 끝나고 용량을 쓰지 않습니다. 원본 폴더를 옮기면 다시 연결해야 합니다.\n복사: 오래 걸리지만 ToonPro 폴더째 옮길 수 있습니다.', buttons: ['연결', '복사', '취소'], cancelId: 2 });
  if (response === 2) return '';
  if (fs.existsSync(ENGINE)) {
    const link = fs.lstatSync(ENGINE).isSymbolicLink();
    if (!link && fs.readdirSync(ENGINE).length) throw new Error('engine 폴더가 비어 있지 않습니다. 내용을 확인해 주세요.');
    link ? fs.unlinkSync(ENGINE) : fs.rmdirSync(ENGINE);
  }
  if (response === 0) fs.symlinkSync(src, ENGINE, 'junction');
  else await fs.promises.cp(src, ENGINE, { recursive: true });
  await startEngine();
  return 'ok';
});
ipcMain.handle('tp:works', () => fs.readdirSync(WORKS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
ipcMain.handle('tp:createWork', (_e, name) => {
  fs.mkdirSync(library(name), { recursive: true });
  fs.mkdirSync(path.join(WORKS, safe(name), '1화'), { recursive: true });
  return safe(name);
});
// 작가 규칙: works/작품명/rules_global.json, works/작품명/회차/rules_episode.json
ipcMain.handle('tp:rules', (_e, op, work, episode, data) => {
  const dir = path.join(WORKS, safe(work));
  const files = { global: path.join(dir, 'rules_global.json'), episode: path.join(dir, safe(episode), 'rules_episode.json') };
  const out = {};
  for (const [key, file] of Object.entries(files)) {
    if (op === 'save') { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data[key], null, 2)); }
    else if (fs.existsSync(file)) out[key] = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return out;
});
ipcMain.handle('tp:restart', async () => { stopEngine(); await startEngine(); await startOllama(); });
ipcMain.handle('tp:items', (_e, work) => listItems(work));
ipcMain.handle('tp:addItem', async (_e, work, meta) => {
  const picked = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), { properties: ['openFile', 'multiSelections'], filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg'] }] });
  if (picked.canceled) return listItems(work);
  const id = Date.now().toString(36);
  const folder = path.join(meta.kind, `${safe(meta.name)}_${id}`);
  const dir = path.join(library(work), folder);
  fs.mkdirSync(dir, { recursive: true });
  const files = picked.filePaths.map((p, i) => { const f = `${i + 1}${path.extname(p).toLowerCase()}`; fs.copyFileSync(p, path.join(dir, f)); return f; });
  writeIndex(work, [...readIndex(work), { ...meta, id, folder, files }]);
  return listItems(work);
});
// 화면에서 읽은 이미지를 작품 폴더에 복사합니다. 한 번에 여러 항목을 등록합니다.
ipcMain.handle('tp:importItems', (_e, work, entries) => {
  const list = readIndex(work), stamp = Date.now().toString(36);
  entries.forEach(({ meta, files }, n) => {
    const id = `${stamp}_${n}`;
    const folder = path.join(meta.kind, `${safe(meta.name)}_${id}`);
    const dir = path.join(library(work), folder);
    fs.mkdirSync(dir, { recursive: true });
    const names = files.map((f, i) => { const out = `${i + 1}${path.extname(f.name).toLowerCase()}`; fs.writeFileSync(path.join(dir, out), Buffer.from(f.data)); return out; });
    list.push({ ...meta, id, folder, files: names });
  });
  writeIndex(work, list);
  return listItems(work);
});
ipcMain.handle('tp:removeItem', async (_e, work, id) => {
  const list = readIndex(work), item = list.find((x) => x.id === id);
  if (item) await shell.trashItem(path.join(library(work), item.folder));
  writeIndex(work, list.filter((x) => x.id !== id));
  return listItems(work);
});

ipcMain.handle('tp:profile', () => {
  const d = fs.statfsSync(path.parse(ROOT).root);
  return { ...require('./profile.cjs')(), freeGB: Math.floor((d.bavail * d.bsize) / 1e9), installed: installed() };
});
require('./installer.cjs')(ROOT, ENGINE, startEngine, startOllama);
require('./generate.cjs')(library, readIndex);
app.whenReady().then(() => { fs.mkdirSync(WORKS, { recursive: true }); startEngine(); startOllama(); });
app.on('will-quit', stopEngine);

module.exports = { ENGINE };
