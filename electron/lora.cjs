// 화풍 LoRA 학습: kohya sd-scripts 설치 → 자동 태깅 → 학습 → ComfyUI/models/loras 저장
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const { ENGINE } = require('./engine.cjs');
const VER = '0.11.1';
let job = { phase: 'idle' }, child = null, stopped = false;

const run = (cmd, args, cwd, onText) => new Promise((ok, no) => {
  if (stopped) return no(new Error('중단됨'));
  let tail = '';
  child = spawn(cmd, args, { cwd, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1' } });
  const read = (b) => { const t = String(b); tail = (tail + t).slice(-600); onText?.(t); };
  child.stdout.on('data', read); child.stderr.on('data', read);
  child.on('error', no);
  child.on('close', (code) => { child = null; code === 0 && !stopped ? ok() : no(new Error(stopped ? '중단됨' : tail)); });
});

/** PC에 Python 3.10이 있으면 쓰고, 없으면 학습 전용 Python을 ToonPro 폴더에 받아 씁니다. */
async function python310(root) {
  if (spawnSync('py', ['-3.10', '-V'], { windowsHide: true }).status === 0) return ['py', ['-3.10']];
  const dir = path.join(root, 'python310'), exe = path.join(dir, 'tools', 'python.exe');
  if (!fs.existsSync(exe)) {
    job.message = '학습용 Python 3.10 내려받는 중';
    const res = await fetch('https://www.nuget.org/api/v2/package/python/3.10.11');
    if (!res.ok) throw new Error(`Python 내려받기 실패 (${res.status})`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, 'python310.zip'), Buffer.from(await res.arrayBuffer()));
    await run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', path.join(root, 'python310.zip'), '-C', dir], root);
    fs.unlinkSync(path.join(root, 'python310.zip'));
  }
  return [exe, []];
}

async function setup(root, report) {
  const src = path.join(root, `sd-scripts-${VER}`), venvDir = path.join(root, 'venv'), py = path.join(venvDir, 'Scripts', 'python.exe'), mark = path.join(root, `ok-${VER}`);
  if (fs.existsSync(mark) && fs.existsSync(py)) return { src, py };

  const notify = (pct, msg) => { job.message = msg; report?.(pct, msg); };
  notify(5, '학습 환경 초기화 중...');
  fs.mkdirSync(root, { recursive: true });

  // 이전 실패로 반쯤 깨진 venv가 남아 있으면 깨끗이 삭제 후 새로 만듭니다.
  if (fs.existsSync(venvDir)) fs.rmSync(venvDir, { recursive: true, force: true });

  const [base, pre] = await python310(root);
  if (!fs.existsSync(src)) {
    notify(15, '학습 스크립트(sd-scripts) 내려받는 중...');
    const res = await fetch(`https://github.com/kohya-ss/sd-scripts/archive/refs/tags/v${VER}.zip`);
    if (!res.ok) throw new Error(`학습 도구 내려받기 실패 (${res.status})`);
    fs.writeFileSync(path.join(root, 'sd.zip'), Buffer.from(await res.arrayBuffer()));
    await run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'sd.zip'], root);
    fs.unlinkSync(path.join(root, 'sd.zip'));
  }

  notify(25, '가상환경(venv) 생성 중...');
  await run(base, [...pre, '-m', 'venv', 'venv'], root);

  notify(35, '기본 빌드 도구 설치 중...');
  await run(py, ['-m', 'pip', 'install', '--upgrade', 'pip<25', 'setuptools<76', 'wheel', 'flit_core>=3.8,<3.11'], root);

  notify(50, 'GPU 연산 엔진(PyTorch CUDA 12.4) 설치 중... (약 2.5GB)');
  await run(py, ['-m', 'pip', 'install', 'torch==2.6.0+cu124', 'torchvision==0.21.0+cu124', '--index-url', 'https://download.pytorch.org/whl/cu124', '--extra-index-url', 'https://pypi.org/simple'], root);

  notify(80, '화풍 학습 필수 패키지 설치 중...');
  await run(py, ['-m', 'pip', 'install', '--prefer-binary', '-r', 'requirements.txt', 'onnx', 'onnxruntime'], src);

  fs.writeFileSync(mark, '');
  notify(100, '작가 화풍 학습 엔진 설치 완료!');
  return { src, py };
}

const KIND = {
  webtoon: ['1e-4', 'korean webtoon, full color, cel shading'],
  manga: ['8e-5', 'manga, monochrome, screentone, ink lineart'],
  action: ['1e-4', 'thick outlines, gekiga, dramatic shadows'],
  sd: ['8e-5', 'chibi, simple shading, cute'],
  water: ['6e-5', 'watercolor (medium), soft colors, illustration'],
};
const jobDir = (id) => {
  if (!/^tpstyle_\d+$/.test(id)) throw new Error('잘못된 작업 번호');
  return path.join(app.getPath('userData'), 'lora', 'jobs', id);
};
function vramMB() {
  const r = spawnSync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'], { windowsHide: true, encoding: 'utf8' });
  return r.status === 0 ? parseInt(r.stdout, 10) || 0 : 0;
}

async function train({ steps, kind, focus, grow }, id) {
  const models = path.join(ENGINE, 'ComfyUI', 'models');
  const ckpts = fs.existsSync(path.join(models, 'checkpoints')) ? fs.readdirSync(path.join(models, 'checkpoints')).filter((f) => /\.(safetensors|ckpt)$/i.test(f)) : [];
  const base = grow ? ckpts.find((f) => f === grow.base) : ckpts.find((f) => /xl/i.test(f)) ?? ckpts[0];
  if (!base) throw new Error('ComfyUI/models/checkpoints에 그림 모델이 없습니다.');
  const xl = /xl|pony|illustrious|noob|animagine/i.test(base);
  const root = path.join(app.getPath('userData'), 'lora'), work = jobDir(id), img = path.join(work, 'img'), out = path.join(models, 'loras');
  const { src, py } = await setup(root);
  fs.mkdirSync(img, { recursive: true }); fs.mkdirSync(out, { recursive: true });
  const [lr, tags] = KIND[kind] ?? KIND.webtoon;
  const vram = vramMB(), res = vram >= 7500 ? 768 : 512;
  const py_dir = app.isPackaged ? path.join(process.resourcesPath, 'python') : path.join(__dirname, '..', 'python');
  Object.assign(job, { step: 1, message: `1단계: 원고 분할·리사이징 (VRAM ${vram ? Math.round(vram / 1024) + 'GB' : '감지 실패'}, ${res}px)` });
  await run(py, [path.join(py_dir, 'lora_prep.py'), path.join(work, 'raw'), img, String(res), kind === 'manga' ? '1' : '0'], work);
  await fetch('http://127.0.0.1:8188/free', { method: 'POST', body: JSON.stringify({ unload_models: true, free_memory: true }) }).catch(() => {});

  Object.assign(job, { step: 2, message: '2단계: AI 화풍 특징 태깅' });
  await run(py, [path.join('finetune', 'tag_images_by_wd14_tagger.py'), img, '--onnx', '--repo_id', 'SmilingWolf/wd-v1-4-convnextv2-tagger-v2', '--batch_size', '1', '--caption_extension', '.txt', '--thresh', '0.35'], src);
  const trigger = grow?.trigger ?? id;
  const points = [grow?.focus, focus].filter(Boolean).join(', ');
  const first = focus && !xl ? focus.split(",").map((t) => `(${t.trim()}:1.2)`).join(", ") : focus;
  for (const name of fs.readdirSync(img).filter((f) => f.endsWith('.png'))) {
    const f = path.join(img, name.replace(/png$/, 'txt'));
    fs.writeFileSync(f, [trigger, first, tags, fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : ''].filter(Boolean).join(', '));
  }

  const toml = path.join(work, 'data.toml');
  fs.writeFileSync(toml, `[general]\nenable_bucket = true\ncaption_extension = ".txt"\n[[datasets]]\nresolution = ${res}\nbatch_size = 1\n[[datasets.subsets]]\nimage_dir = '${img}'\nnum_repeats = 10\n`);
  Object.assign(job, { step: 3, message: '3단계: GPU 신경망 학습' });
  const args = [xl ? 'sdxl_train_network.py' : 'train_network.py', '--pretrained_model_name_or_path', path.join(models, 'checkpoints', base), '--dataset_config', toml,
    '--output_dir', out, '--output_name', id, '--save_model_as', 'safetensors', '--network_module', 'networks.lora', '--network_dim', '16', '--network_alpha', '8',
    '--learning_rate', lr, '--optimizer_type', 'AdamW', '--max_train_steps', String(steps), '--mixed_precision', 'fp16', '--save_precision', 'fp16',
    '--gradient_checkpointing', '--sdpa', '--cache_latents', '--cache_latents_to_disk', '--max_data_loader_n_workers', '0'];
  if (xl) args.push('--network_train_unet_only', '--cache_text_encoder_outputs', '--no_half_vae');
  if (grow) {
    const prev = path.join(out, path.basename(grow.file));
    if (!fs.existsSync(prev)) throw new Error(`기존 화풍 파일이 없습니다: ${grow.file}`);
    args.push('--network_weights', prev, '--dim_from_weights');
  }
  if (focus && !xl) args.push('--weighted_captions');
  await run(py, args, src, (t) => {
    const m = [...t.matchAll(/steps:.*?(\d+)\/(\d+) \[[\d:]+<([\d:]+)/g)].pop();
    if (m) Object.assign(job, { pct: Math.floor((m[1] / m[2]) * 100), eta: m[3] });
  });
  fs.rmSync(work, { recursive: true, force: true });
  return { file: `${id}.safetensors`, trigger, base, focus: points };
}

exports.prepare = (report) => (job.phase !== 'running' && (stopped = false), setup(path.join(app.getPath('userData'), 'lora'), report));
ipcMain.handle('tp:loraBegin', async () => {
  await require('./engines.cjs').assertOn('lora');
  if (job.phase === 'running') throw new Error('이미 학습 중입니다.');
  return `tpstyle_${Date.now()}`;
});
ipcMain.handle('tp:loraUpload', (_e, id, i, url) => {
  const dir = path.join(jobDir(id), 'raw');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${String(Number(i)).padStart(4, '0')}.img`), Buffer.from(url.split(',')[1], 'base64'));
});
ipcMain.handle('tp:loraStart', (_e, q) => {
  if (job.phase === 'running') throw new Error('이미 학습 중입니다.');
  const id = q.id;
  jobDir(id);
  stopped = false; job = { phase: 'running', id, pct: 0, message: '준비 중' };
  train(q, id).then((lora) => { job = { phase: 'done', id, lora }; }, (e) => { job = { phase: 'error', id, message: e.message }; });
  return id;
});
ipcMain.handle('tp:loraStatus', () => job);
ipcMain.handle('tp:loraStop', () => { stopped = true; if (child) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }); });
