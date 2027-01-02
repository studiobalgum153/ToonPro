// 엔진 설치 도우미: ComfyUI 포터블, 모델, IPAdapter 확장을 차례로 받아 배치합니다. 끊기면 이어받습니다.
const { ipcMain, net } = require('electron');
const { execFile, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const createProgress = require('./install-progress.cjs');
const HF = 'https://huggingface.co';
const M = 'ComfyUI/models';
const MODELS = [
  ['그림 모델', `${HF}/cagliostrolab/animagine-xl-3.1/resolve/main/animagine-xl-3.1.safetensors`, `${M}/checkpoints/animagine-xl-3.1.safetensors`],
  ['윤곽 모델', `${HF}/diffusers/controlnet-canny-sdxl-1.0/resolve/main/diffusion_pytorch_model.fp16.safetensors`, `${M}/controlnet/controlnet-canny-sdxl.safetensors`],
  ['화풍 참조 모델', `${HF}/h94/IP-Adapter/resolve/main/sdxl_models/ip-adapter-plus_sdxl_vit-h.safetensors`, `${M}/ipadapter/ip-adapter-plus_sdxl_vit-h.safetensors`],
  ['얼굴 참조 모델', `${HF}/h94/IP-Adapter/resolve/main/sdxl_models/ip-adapter-plus-face_sdxl_vit-h.safetensors`, `${M}/ipadapter/ip-adapter-plus-face_sdxl_vit-h.safetensors`],
  ['이미지 인식 모델', `${HF}/h94/IP-Adapter/resolve/main/models/image_encoder/model.safetensors`, `${M}/clip_vision/CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors`],
];
const run = (file, args) => new Promise((ok, no) => execFile(file, args, { windowsHide: true, maxBuffer: 1 << 26 }, (e) => (e ? no(new Error('압축 해제 실패: ' + e.message)) : ok())));

// 서버가 알려 주는 원본 크기와 SHA-256. Hugging Face는 302 응답의 x-linked-* 헤더에 담습니다.
async function remoteInfo(url) {
  for (let hop = 0; hop < 10; hop++) {
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(30000) });
    const linked = Number(res.headers.get('x-linked-size') || 0);
    if (linked) return { size: linked, sha: (res.headers.get('x-linked-etag') || '').match(/[0-9a-f]{64}/)?.[0] };
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (next) { url = new URL(next, url).href; continue; }
    if (!res.ok) throw new Error(`파일 정보 확인 실패 (${res.status})`);
    return { size: Number(res.headers.get('content-length') || 0) };
  }
  throw new Error('리다이렉트가 너무 많습니다.');
}
const hashOf = async (file) => {
  const h = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
};
async function broken(file, { size, sha }) {
  if (size && fs.statSync(file).size !== size) return true;
  return Boolean(sha) && (await hashOf(file)) !== sha;
}

// 처음 시도 + 자동 재시도 3회. 받다 끊기면 받은 곳부터 이어받습니다.
async function download(url, dest, report) {
  for (let attempt = 0; ; attempt++) {
    try {
      const info = await remoteInfo(url);
      // 이미 있는 파일은 크기만 확인합니다(수 GB 해시는 새로 받은 파일에만).
      if (fs.existsSync(dest)) {
        if (!info.size || fs.statSync(dest).size === info.size) return;
        fs.unlinkSync(dest);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const part = dest + '.part';
      if (!(fs.existsSync(part) && info.size && fs.statSync(part).size === info.size)) await fetchPart(url, part, report);
      if (await broken(part, info)) {
        if (!info.size || fs.statSync(part).size >= info.size) fs.unlinkSync(part); // 깨진 파일은 버립니다
        throw new Error(`파일 검증 실패: ${path.basename(dest)}`);
      }
      fs.renameSync(part, dest);
      return;
    } catch (e) {
      if (attempt >= 3) throw new Error(`${e.message} (3번 다시 시도했습니다. 설치를 다시 누르면 이어받습니다.)`);
      await new Promise((r) => setTimeout(r, (attempt + 1) * 3000));
    }
  }
}
async function fetchPart(url, part, report) {
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  // 60초 동안 데이터가 없으면 끊긴 것으로 봅니다.
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), 60000);
  try {
    const res = await net.fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: stop.signal });
    if (res.status === 416) fs.unlinkSync(part);
    if (!res.ok) throw new Error(`다운로드 실패 (${res.status})`);
    if (res.status !== 206) have = 0;
    const total = have + Number(res.headers.get('content-length') || 0);
    const out = await fs.promises.open(part, have ? 'a' : 'w');
    let last = -1, sent = 0;
    try {
      for await (const chunk of res.body) {
        clearTimeout(timer);
        timer = setTimeout(() => stop.abort(), 60000);
        await out.write(chunk);
        have += chunk.length;
        const pct = total ? Math.floor((have / total) * 100) : 0;
        // 1%가 바뀌거나 0.5초가 지나면 받은 용량을 알립니다(속도 표시용).
        if (pct !== last || Date.now() - sent >= 500) { last = pct; sent = Date.now(); report(pct, have, total); }
      }
    } finally { await out.close(); }
  } finally { clearTimeout(timer); }
}

// 글 엔진(Ollama)과 글 모델. 모델 이름은 src/webtoon/ollama.tsx의 MODEL과 같아야 합니다.
const TEXT_MODEL = 'qwen2.5:7b';
const OLLAMA = 'http://127.0.0.1:11434';
async function installWriter(ROOT, startOllama, at, setupUrl) {
  const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe');
  const up = () => fetch(`${OLLAMA}/api/version`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
  if (!fs.existsSync(exe) && !(await up())) {
    const setup = path.join(ROOT, 'OllamaSetup.exe');
    await download(setupUrl, setup, at('writer-download'));
    at('writer-install')(0);
    await new Promise((ok, no) => execFile(setup, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-'], (e) => (e ? no(new Error('글 엔진 설치 실패: ' + e.message)) : ok())));
    // 설치 직후 자동으로 켜지는 프로그램을 끄고, ToonPro 설정으로 다시 켭니다.
    try { execFileSync('taskkill', ['/f', '/im', 'ollama app.exe', '/im', 'ollama.exe'], { windowsHide: true }); } catch { /* 켜진 것 없음 */ }
    fs.unlinkSync(setup);
  }
  await startOllama();
  for (let i = 0; !(await up()); i++) {
    if (i >= 60) throw new Error('글 엔진이 켜지지 않았습니다.');
    await new Promise((r) => setTimeout(r, 1000));
  }
  const res = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model: TEXT_MODEL }) });
  if (!res.ok) throw new Error(`글 모델 받기 실패 (${res.status})`);
  const text = new TextDecoder();
  const pull = at('writer-model');
  let rest = '', done = false;
  for await (const chunk of res.body) {
    const lines = (rest + text.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const s = JSON.parse(line);
      if (s.error) throw new Error('글 모델 받기 실패: ' + s.error);
      if (s.status === 'success') done = true;
      pull(s.total ? Math.floor(((s.completed || 0) / s.total) * 100) : 0, s.completed || 0, s.total || 0);
    }
  }
  if (!done) throw new Error('글 모델 받기가 끊겼습니다. 설치를 다시 눌러 주세요.');
}

module.exports = (ROOT, ENGINE, startEngine, startOllama) => {
  let busy = false;
  ipcMain.handle('tp:install', async (e, options) => {
    if (busy) throw new Error('이미 설치 중입니다.');
    busy = true;
    // 단계명·전체 진행률·용량·속도를 설치 도우미 창으로 보냅니다.
    const progress = createProgress((v) => e.sender.send('tp:progress', v), MODELS.map((m) => m[0]));
    const at = progress.at;
    try {
      progress.start();
      let gpu;
      try { gpu = execFileSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8', windowsHide: true }); }
      catch { throw new Error('NVIDIA 그래픽카드(드라이버)를 찾지 못했습니다. 이 PC에서는 자동 설치를 할 수 없습니다.'); }
      const spec = require('./profile.cjs')();
      require('./install-policy.cjs')(spec, options);
      fs.mkdirSync(ROOT, { recursive: true });
      // 관제실에 등록한 주소가 있으면 그것을, 없으면 기본 주소를 씁니다.
      const remote = (await require('./cloud.cjs').manifest()) || {};
      const from = (id, fallback) => (remote[id]?.url?.startsWith('https://') ? remote[id].url : fallback);
      const has = fs.existsSync(path.join(ENGINE, 'run_nvidia_gpu.bat'));
      const disk = fs.statfsSync(ROOT);
      if (!has && disk.bavail * disk.bsize < 30e9) throw new Error('저장 공간이 30GB 이상 필요합니다.');
      if (!has) {
        // 다른 파일이 있어도 멈추지 않습니다. 지우지 않고 이름만 바꿔 보관한 뒤 설치합니다.
        if (fs.existsSync(ENGINE) && fs.readdirSync(ENGINE).length) fs.renameSync(ENGINE, `${ENGINE}.backup-${Date.now()}`);
        // GTX 10 시리즈 이하는 별도 패키지가 필요합니다.
        const old = /GTX? ?(10[1-8]0|9\d0)/i.test(gpu);
        const pack = path.join(ROOT, 'comfyui.7z'), tool = path.join(ROOT, '7zr.exe');
        await download(from('sevenzip', 'https://www.7-zip.org/a/7zr.exe'), tool, at('tool'));
        await download(from(old ? 'comfyui_old' : 'comfyui', `https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia${old ? '_cu126' : ''}.7z`), pack, at('comfy'));
        at('extract')(0);
        await run(tool, ['x', pack, `-o${ROOT}`, '-y']);
        if (fs.existsSync(ENGINE)) fs.rmdirSync(ENGINE);
        fs.renameSync(path.join(ROOT, 'ComfyUI_windows_portable'), ENGINE);
        fs.unlinkSync(pack);
      }
      for (const [i, [name, url, to]] of MODELS.entries()) await download(from(name, url), path.join(ENGINE, to), at(`model:${i}`));
      const nodes = path.join(ENGINE, 'ComfyUI', 'custom_nodes');
      if (!fs.existsSync(path.join(nodes, 'ComfyUI_IPAdapter_plus')) && !fs.existsSync(path.join(nodes, 'ComfyUI_IPAdapter_plus-main'))) {
        const zip = path.join(ROOT, 'ipadapter.zip');
        await download(from('ipadapter', 'https://github.com/cubiq/ComfyUI_IPAdapter_plus/archive/refs/heads/main.zip'), zip, at('extension'));
        await run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', nodes]);
        fs.unlinkSync(zip);
      }
      // 도메인 웹 앱에서도 접속할 수 있게 실행 파일에 CORS 옵션을 넣습니다.
      for (const bat of ['run_nvidia_gpu.bat']) {
        const file = path.join(ENGINE, bat);
        const text = fs.readFileSync(file, 'utf8');
        if (!text.includes('--enable-cors-header')) fs.writeFileSync(file, text.replace(/^.*main\.py.*$/m, (line) => `${line.trimEnd()} --enable-cors-header *`));
      }
      await installWriter(ROOT, startOllama, at, from('ollama', 'https://ollama.com/download/OllamaSetup.exe'));
      await startEngine();
      progress.done(); // "모든 엔진 설치가 완료되었습니다!" → 화면이 엔진에 다시 연결합니다.
    } finally { busy = false; }
  });
};

module.exports.download = download;
// FFmpeg: audio.cjs와 같은 폴더에 설치하며, 있으면 건너뜁니다.
module.exports.ffmpeg = async (report) => {
  const dir = 'C:\\ToonPro\\engines\\ffmpeg';
  if (fs.existsSync(path.join(dir, 'bin', 'ffmpeg.exe'))) return;
  const zip = dir + '.zip', temp = dir + '.tmp';
  await download('https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip', zip, report);
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp, { recursive: true });
  await run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', temp]);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(path.join(temp, fs.readdirSync(temp)[0]), dir);
  fs.rmSync(temp, { recursive: true, force: true });
  fs.unlinkSync(zip);
};
