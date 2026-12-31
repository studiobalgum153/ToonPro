// 화풍 LoRA 학습: kohya sd-scripts 설치 → 자동 태깅 → 학습 → ComfyUI/models/loras 저장
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const { ENGINE } = require('./engine.cjs');
const VER = '0.11.1';
let job = { phase: 'idle' }, child = null, stopped = false;

const run = (cmd, args, cwd, onText) => new Promise((ok, no) => {
  if (stopped) return no(new Error('중단됨'));
  let tail = '';
  child = spawn(cmd, args, { cwd, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  const read = (b) => { const t = String(b); tail = (tail + t).slice(-600); onText?.(t); };
  child.stdout.on('data', read); child.stderr.on('data', read);
  child.on('error', no);
  child.on('close', (code) => { child = null; code === 0 && !stopped ? ok() : no(new Error(stopped ? '중단됨' : tail)); });
});

async function setup(root) {
  const src = path.join(root, `sd-scripts-${VER}`), py = path.join(root, 'venv', 'Scripts', 'python.exe'), mark = path.join(root, `ok-${VER}`);
  if (fs.existsSync(mark)) return { src, py };
  if (spawnSync('py', ['-3.10', '-V'], { windowsHide: true }).status !== 0) throw new Error('Python 3.10(64비트)을 먼저 설치해 주세요: python.org');
  job.message = '학습 도구 설치 중 (처음 한 번, 수 GB 내려받기)';
  fs.mkdirSync(root, { recursive: true });
  const res = await fetch(`https://github.com/kohya-ss/sd-scripts/archive/refs/tags/v${VER}.zip`);
  if (!res.ok) throw new Error(`학습 도구 내려받기 실패 (${res.status})`);
  fs.writeFileSync(path.join(root, 'sd.zip'), Buffer.from(await res.arrayBuffer()));
  await run('tar', ['-xf', 'sd.zip'], root);
  await run('py', ['-3.10', '-m', 'venv', 'venv'], root);
  // cu124 빌드는 GTX 10 시리즈(Pascal)를 지원합니다.
  await run(py, ['-m', 'pip', 'install', 'torch==2.6.0', 'torchvision==0.21.0', '--index-url', 'https://download.pytorch.org/whl/cu124'], root);
  await run(py, ['-m', 'pip', 'install', '-r', 'requirements.txt', 'onnx', 'onnxruntime'], src);
  fs.writeFileSync(mark, '');
  return { src, py };
}

async function train({ images, steps }, id) {
  const models = path.join(ENGINE, 'ComfyUI', 'models');
  const ckpts = fs.existsSync(path.join(models, 'checkpoints')) ? fs.readdirSync(path.join(models, 'checkpoints')).filter((f) => /\.(safetensors|ckpt)$/i.test(f)) : [];
  const base = ckpts.find((f) => /xl/i.test(f)) ?? ckpts[0];
  if (!base) throw new Error('ComfyUI/models/checkpoints에 그림 모델이 없습니다.');
  const xl = /xl|pony|illustrious|noob|animagine/i.test(base);
  const root = path.join(app.getPath('userData'), 'lora'), work = path.join(root, 'jobs', id), img = path.join(work, 'img'), out = path.join(models, 'loras');
  const { src, py } = await setup(root);
  fs.mkdirSync(img, { recursive: true }); fs.mkdirSync(out, { recursive: true });
  images.forEach((u, i) => fs.writeFileSync(path.join(img, `${i}.jpg`), Buffer.from(u.split(',')[1], 'base64')));
  await fetch('http://127.0.0.1:8188/free', { method: 'POST', body: JSON.stringify({ unload_models: true, free_memory: true }) }).catch(() => {});

  job.message = '1단계: 이미지 전처리 및 AI 자동 태깅';
  await run(py, [path.join('finetune', 'tag_images_by_wd14_tagger.py'), img, '--onnx', '--repo_id', 'SmilingWolf/wd-v1-4-convnextv2-tagger-v2', '--batch_size', '1', '--caption_extension', '.txt', '--thresh', '0.35'], src);
  images.forEach((_, i) => { const f = path.join(img, `${i}.txt`); fs.writeFileSync(f, [id, fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : ''].filter(Boolean).join(', ')); });

  const toml = path.join(work, 'data.toml');
  fs.writeFileSync(toml, `[general]\nenable_bucket = true\ncaption_extension = ".txt"\n[[datasets]]\nresolution = ${xl ? 768 : 512}\nbatch_size = 1\n[[datasets.subsets]]\nimage_dir = '${img}'\nnum_repeats = 10\n`);
  job.message = '2단계: GPU 화풍 신경망 학습';
  const args = [xl ? 'sdxl_train_network.py' : 'train_network.py', '--pretrained_model_name_or_path', path.join(models, 'checkpoints', base), '--dataset_config', toml,
    '--output_dir', out, '--output_name', id, '--save_model_as', 'safetensors', '--network_module', 'networks.lora', '--network_dim', '16', '--network_alpha', '8',
    '--learning_rate', '1e-4', '--optimizer_type', 'AdamW', '--max_train_steps', String(steps), '--mixed_precision', 'fp16', '--save_precision', 'fp16',
    '--gradient_checkpointing', '--sdpa', '--cache_latents', '--cache_latents_to_disk', '--max_data_loader_n_workers', '0'];
  if (xl) args.push('--network_train_unet_only', '--cache_text_encoder_outputs', '--no_half_vae');
  await run(py, args, src, (t) => {
    const m = [...t.matchAll(/steps:.*?(\d+)\/(\d+) \[[\d:]+<([\d:]+)/g)].pop();
    if (m) Object.assign(job, { pct: Math.floor((m[1] / m[2]) * 100), eta: m[3] });
  });
  fs.rmSync(work, { recursive: true, force: true });
  return { file: `${id}.safetensors`, trigger: id, base };
}

ipcMain.handle('tp:loraStart', (_e, q) => {
  if (job.phase === 'running') throw new Error('이미 학습 중입니다.');
  const id = `tpstyle_${Date.now()}`;
  stopped = false; job = { phase: 'running', id, pct: 0, message: '준비 중' };
  train(q, id).then((lora) => { job = { phase: 'done', id, lora }; }, (e) => { job = { phase: 'error', id, message: e.message }; });
  return id;
});
ipcMain.handle('tp:loraStatus', () => job);
ipcMain.handle('tp:loraStop', () => { stopped = true; if (child) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }); });
