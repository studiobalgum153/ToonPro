// 엔진 설치 도우미: ComfyUI 포터블, 모델, IPAdapter 확장을 차례로 받아 배치합니다. 끊기면 이어받습니다.
const { ipcMain, net } = require('electron');
const { execFile, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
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

// 끊기면 받은 곳부터 최대 5번 다시 시도합니다.
async function download(url, dest, report) {
  for (let n = 1; ; n++) {
    try { return await fetchFile(url, dest, report); }
    catch (e) {
      if (n >= 5) throw e;
      await new Promise((r) => setTimeout(r, n * 3000));
    }
  }
}
async function fetchFile(url, dest, report) {
  if (fs.existsSync(dest)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part';
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  const res = await net.fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {} });
  if (res.status === 416) fs.unlinkSync(part); // 이어받기 정보가 어긋나면 처음부터
  if (!res.ok) throw new Error(`다운로드 실패 (${res.status}): ${path.basename(dest)}`);
  if (res.status !== 206) have = 0;
  const total = have + Number(res.headers.get('content-length') || 0);
  const out = await fs.promises.open(part, have ? 'a' : 'w');
  let last = -1;
  try {
    for await (const chunk of res.body) {
      await out.write(chunk);
      have += chunk.length;
      const pct = total ? Math.floor((have / total) * 100) : 0;
      if (pct !== last) report((last = pct));
    }
  } finally { await out.close(); }
  if (total && have !== total) throw new Error('다운로드가 끊겼습니다. 다시 누르면 이어받습니다.');
  fs.renameSync(part, dest);
}

module.exports = (ROOT, ENGINE, startEngine) => {
  let busy = false;
  ipcMain.handle('tp:install', async (e) => {
    if (busy) throw new Error('이미 설치 중입니다.');
    busy = true;
    const say = (message, percent) => e.sender.send('tp:progress', { message, percent });
    try {
      let gpu;
      try { gpu = execFileSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8', windowsHide: true }); }
      catch { throw new Error('NVIDIA 그래픽카드(드라이버)를 찾지 못했습니다. 이 PC에서는 자동 설치를 할 수 없습니다.'); }
      const spec = require('./profile.cjs')();
      if (!spec.ok) throw new Error(`그래픽 메모리 ${spec.vram}GB: 내 PC 그림 생성에는 6GB 이상이 필요합니다. 온라인 AI 모드를 사용해 주세요.`);
      fs.mkdirSync(ROOT, { recursive: true });
      const has = fs.existsSync(path.join(ENGINE, 'run_nvidia_gpu.bat'));
      const disk = fs.statfsSync(ROOT);
      if (!has && disk.bavail * disk.bsize < 30e9) throw new Error('저장 공간이 30GB 이상 필요합니다.');
      if (!has) {
        if (fs.existsSync(ENGINE) && fs.readdirSync(ENGINE).length) throw new Error(`${ENGINE} 폴더에 다른 파일이 있습니다.`);
        // GTX 10 시리즈 이하는 별도 패키지가 필요합니다.
        const old = /GTX? ?(10[1-8]0|9\d0)/i.test(gpu);
        const pack = path.join(ROOT, 'comfyui.7z'), tool = path.join(ROOT, '7zr.exe');
        await download('https://www.7-zip.org/a/7zr.exe', tool, (p) => say('압축 도구 받는 중', p));
        await download(`https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia${old ? '_cu126' : ''}.7z`, pack, (p) => say('ComfyUI 받는 중', p));
        say('압축 푸는 중 (몇 분 걸립니다)', 0);
        await run(tool, ['x', pack, `-o${ROOT}`, '-y']);
        if (fs.existsSync(ENGINE)) fs.rmdirSync(ENGINE);
        fs.renameSync(path.join(ROOT, 'ComfyUI_windows_portable'), ENGINE);
        fs.unlinkSync(pack);
      }
      for (const [i, [name, url, to]] of MODELS.entries()) await download(url, path.join(ENGINE, to), (p) => say(`${name} 받는 중 (${i + 1}/${MODELS.length})`, p));
      const nodes = path.join(ENGINE, 'ComfyUI', 'custom_nodes');
      if (!fs.existsSync(path.join(nodes, 'ComfyUI_IPAdapter_plus')) && !fs.existsSync(path.join(nodes, 'ComfyUI_IPAdapter_plus-main'))) {
        const zip = path.join(ROOT, 'ipadapter.zip');
        await download('https://github.com/cubiq/ComfyUI_IPAdapter_plus/archive/refs/heads/main.zip', zip, (p) => say('참조 확장 받는 중', p));
        await run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', nodes]);
        fs.unlinkSync(zip);
      }
      say('설치 완료. 엔진을 켜는 중입니다.', 100);
      await startEngine();
    } finally { busy = false; }
  });
};
