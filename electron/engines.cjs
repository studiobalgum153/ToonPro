// 추가 엔진: 관제실 목록, 승인 코드, 설치(이미 있으면 건너뜀), ON/OFF
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const cfg = require('./toonpro.config.json');
const { ENGINE } = require('./engine.cjs');
const { download } = require('./installer.cjs');

const file = () => path.join(app.getPath('userData'), 'engines.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return { codes: {}, on: {}, installed: {}, list: [] }; } };
const save = (s) => fs.writeFileSync(file(), JSON.stringify(s));
async function rpc(name, body) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(6000), body: JSON.stringify(body),
    headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' } });
  if (res.status === 404) throw new Error('관제실 DB에 최신 SQL(v8·v9)이 아직 적용되지 않았습니다.');
  if (!res.ok) throw new Error(`관제실 응답 ${res.status}`);
  return res.json();
}
// 온라인 AI 웹허브(라이트): 받을 파일도 승인 코드도 없이 항상 켜져 있습니다.
const isHub = (id) => id === 'ai' || id === 'online';
async function list() {
  const s = read();
  try { s.mine = await rpc('my_engines', { p_device: require('./license.cjs').deviceCode() }); } catch { /* 마지막 값 사용 */ }
  try { s.list = await rpc('list_engines', {}); save(s); } catch { /* 오프라인: 마지막 목록 사용 */ }
  // 핵심 파일이 이미 받아져 있으면 바로 '설치됨(ON)'으로 인식합니다.
  if (!busy && !s.installed.motion && coreReady()) { s.installed.motion = PACK.motion.v; s.on.motion = true; save(s); }
  return s.list.filter((e) => !['text', 'image', 'audio'].includes(e.id)).map((e) => ({ ...e, unlocked: isHub(e.id) || !e.locked || !!s.codes[e.id] || !!s.mine?.includes(e.id), granted: !!s.mine?.includes(e.id), installed: isHub(e.id) || !!s.installed[e.id], on: isHub(e.id) || !!s.on[e.id], picked: !!s.pick?.includes(e.id) }));
}
async function allowed(id) {
  const e = (await list()).find((x) => x.id === id);
  if (isHub(id)) return e ?? { id, name: '온라인 AI 웹허브 (라이트)' };
  if (!e) throw new Error('제작자가 공개하지 않은 엔진입니다.');
  if (e.locked && !e.granted && (await rpc('verify_engine_code', { p_engine: id, p_code: read().codes[id] ?? '', p_device: require('./license.cjs').deviceCode() })) !== 'ok') throw new Error('승인 코드를 입력해 주세요.');
  return e;
}

const HF = 'https://huggingface.co', GH = 'https://github.com';
const PACK = {
  motion: {
    v: 3, ffmpeg: true, // 구성이 바뀌면 v를 올려 기존 설치에도 추가분을 받습니다.
    nodes: ['Fannovel16/comfyui_controlnet_aux', 'Kosinkadink/ComfyUI-AnimateDiff-Evolved', 'Kosinkadink/ComfyUI-VideoHelperSuite', 'kijai/ComfyUI-LivePortraitKJ'],
    models: [
      [`${HF}/guoyww/animatediff/resolve/main/mm_sdxl_v10_beta.ckpt`, 'animatediff_models/mm_sdxl_v10_beta.ckpt'],
      [`${HF}/xinsir/controlnet-openpose-sdxl-1.0/resolve/main/diffusion_pytorch_model.safetensors`, 'controlnet/controlnet-openpose-sdxl.safetensors'],
      [`${HF}/diffusers/controlnet-depth-sdxl-1.0/resolve/main/diffusion_pytorch_model.fp16.safetensors`, 'controlnet/controlnet-depth-sdxl.safetensors'],
      // LivePortrait 얼굴 립싱크 모델
      ...['appearance_feature_extractor.safetensors', 'motion_extractor.safetensors', 'warping_module.safetensors', 'spade_generator.safetensors', 'stitching_retargeting_module.safetensors', 'landmark.onnx']
        .map((f) => [`${HF}/Kijai/LivePortrait_safetensors/resolve/main/${f}`, `liveportrait/${f}`]),
    ],
  },
};
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 26 }, (e, _o, err) => (e ? no(new Error(String(err || e.message).slice(-400))) : ok())));

async function install(id, report) {
  if (isHub(id)) return; // 웹 서비스: 패키지 검사 없이 통과
  if (id === 'lora') return require('./lora.cjs').prepare(report);
  const pack = PACK[id];
  if (!pack) throw new Error('아직 설치 패키지가 지정되지 않은 엔진입니다.');
  const py = path.join(ENGINE, 'python_embeded', 'python.exe');
  if (!fs.existsSync(py)) throw new Error('기본 그림 엔진을 먼저 설치해 주세요.');
  if (pack.ffmpeg) await require('./installer.cjs').ffmpeg((p) => report(p, 'FFmpeg'));
  const total = pack.models.length + pack.nodes.length;
  let n = 0;
  const at = (label) => (p = 0) => report(Math.floor(((n + p / 100) / total) * 100), label);
  for (const [url, to] of pack.models) {
    at(to)();
    const dest = path.join(ENGINE, 'ComfyUI', 'models', to);
    // 완성된 파일만 이 이름으로 남으므로, 있으면 다시 받지 않습니다.
    if (!fs.existsSync(dest)) {
      try { await download(url, dest, at(to)); }
      catch (err) { if (!optional(to)) throw err; console.warn('[선택 모듈 건너뜀]', to, err.message); }
    }
    n++;
  }
  const root = path.join(ENGINE, 'ComfyUI', 'custom_nodes');
  for (const repo of pack.nodes) {
    at(repo)();
    const dir = path.join(root, `${repo.split('/')[1]}-main`), mark = path.join(dir, '.tp-ok');
    if (!fs.existsSync(mark)) {
      const opt = optional(repo), exec = opt ? runLimited : run;
      try {
        if (!(opt && fs.existsSync(path.join(dir, '__init__.py')))) {
          const zip = path.join(root, `${repo.split('/')[1]}.zip`), url = `${GH}/${repo}/archive/refs/heads/main.zip`;
          if (opt) {
            const res = await fetch(url, { signal: AbortSignal.timeout(LIMIT) });
            if (!res.ok) throw new Error(`다운로드 실패 ${res.status}`);
            fs.mkdirSync(root, { recursive: true });
            fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
          } else await download(url, zip, at(repo));
          await exec(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', root]);
          fs.unlinkSync(zip);
        }
        const req = path.join(dir, 'requirements.txt');
        if (fs.existsSync(req)) await exec(py, ['-m', 'pip', 'install', '--retries', '5', '-r', req]);
        fs.writeFileSync(mark, '');
      } catch (err) {
        if (!opt) throw err;
        console.warn('[선택 모듈 건너뜀]', repo, err.message);
      }
    }
    n++;
  }
}

let busy = false;
// 립싱크(LivePortrait)는 보조 확장입니다. 지연·실패해도 설치를 멈추지 않습니다.
const optional = (x) => /liveportrait/i.test(x);
const LIMIT = 30000;
/** 시간이 지나면 하위 프로세스까지 종료하고 바로 실패 처리합니다. */
const runLimited = (cmd, args) => new Promise((ok, no) => {
  const child = require('child_process').spawn(cmd, args, { windowsHide: true, stdio: 'ignore' });
  const timer = setTimeout(() => { execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); no(new Error('30초 시간 초과')); }, LIMIT);
  child.on('error', (err) => { clearTimeout(timer); no(err); });
  child.on('exit', (code) => { clearTimeout(timer); code === 0 ? ok() : no(new Error(`${path.basename(cmd)} 종료 코드 ${code}`)); });
});
/** 핵심 모션 모듈(AnimateDiff·OpenPose 등)이 이미 모두 있는지 확인합니다. */
function coreReady() {
  const comfy = path.join(ENGINE, 'ComfyUI');
  return PACK.motion.models.filter(([, to]) => !optional(to)).every(([, to]) => fs.existsSync(path.join(comfy, 'models', to)))
    && PACK.motion.nodes.filter((r) => !optional(r)).every((r) => fs.existsSync(path.join(comfy, 'custom_nodes', `${r.split('/')[1]}-main`, '.tp-ok')));
}
ipcMain.handle('tp:engineList', list);
ipcMain.handle('tp:engineRedeem', async (_e, id, code) => {
  const r = await rpc('verify_engine_code', { p_engine: id, p_code: String(code).trim(), p_device: require('./license.cjs').deviceCode() });
  if (r !== 'ok') throw new Error(r === 'used' ? '이미 사용된 코드입니다.' : '승인 코드가 맞지 않습니다.');
  const s = read(); s.codes[id] = String(code).trim(); save(s);
});
// 설치 도우미에서 체크해 둔 추가 엔진을 PC에도 저장해, 창을 닫았다 열어도 유지합니다.
ipcMain.handle('tp:enginePick', (_e, ids) => { const s = read(); s.pick = Array.isArray(ids) ? ids.map(String).slice(0, 50) : []; save(s); });
ipcMain.handle('tp:engineToggle', async (_e, id, on) => {
  if (isHub(id)) return; // 항상 ON
  if (on) await allowed(id);
  const s = read(); s.on[id] = !!on; save(s);
});
ipcMain.handle('tp:engineInstall', async (e, ids) => {
  if (busy) throw new Error('이미 설치 중입니다.');
  busy = true;
  const send = (pct, message) => e.sender.send('tp:progress', { pct, message });
  try {
    for (const [i, id] of ids.entries()) {
      if (isHub(id)) continue;
      const item = await allowed(id);
      if (id !== 'motion' && id !== 'lora' && read().installed[id] === (PACK[id]?.v ?? true)) continue; // motion은 빠진 파일만 채우고, lora는 prepare()가 설치 여부를 직접 확인합니다.
      const report = (p, label) => send(Math.floor((i * 100 + p) / ids.length), `${item.name}: ${label}`);
      report(0, '설치 중');
      try { await install(id, report); }
      catch (err) { require('./heartbeat.cjs').note(id, err.message); throw err; }
      const s = read(); s.installed[id] = PACK[id]?.v ?? true; s.on[id] = true; save(s);
      require('./heartbeat.cjs').note(id, '');
    }
    send(100, '선택한 엔진 설치 완료. 그림 엔진을 다시 시작해 주세요.');
  } finally { busy = false; }
});
require('./heartbeat.cjs');
module.exports = {
  /** 목록을 한 번도 받지 못한 PC(관제실 v5 적용 전)는 기존처럼 허용합니다. */
  async assertOn(id) {
    await list();
    if (!read().list.length) return;
    await allowed(id);
    if (read().on[id] === false) throw new Error('엔진 세팅에서 해당 엔진을 켜 주세요.');
  },
};
