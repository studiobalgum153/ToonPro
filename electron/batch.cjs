// 폴더 일괄 마감: 원고를 1장씩 처리해 바로 저장합니다. 결과가 이미 있으면 건너뜁니다.
const { app, ipcMain, dialog, shell, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const URL_ = 'http://127.0.0.1:8188';
const allowed = new Set(); // 선택 창에서 고른 폴더와 기본 완성본 폴더만 사용
const STAGES = {
  line: { denoise: 0.45, prompt: 'clean lineart, ink, monochrome, white background' },
  color: { denoise: 0.55, prompt: 'webtoon coloring, cel shading, detailed colors' },
  upscale: null,
};
let job = { running: false, paused: false, done: 0, total: 0, failed: [], eta: 0, error: '' };

const images = (dir) => fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
const check = (dir) => { if (!allowed.has(dir)) throw new Error('폴더를 다시 선택해 주세요.'); return dir; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (route, init) => {
  const r = await fetch(URL_ + route, { signal: AbortSignal.timeout(60000), ...init });
  if (!r.ok) throw new Error(`ComfyUI ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
};
const post = (route, body) => api(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const options = (info, node, key) => info[node]?.input.required[key]?.[0] ?? [];

async function render(file, q, info) {
  const fd = new FormData();
  fd.append('image', new Blob([fs.readFileSync(file)]), 'toonpro_batch' + path.extname(file));
  fd.append('overwrite', 'true');
  const { name } = await (await api('/upload/image', { method: 'POST', body: fd })).json();
  const w = { 1: { class_type: 'LoadImage', inputs: { image: name } } };
  let n = 1;
  const add = (class_type, inputs) => { w[++n] = { class_type, inputs }; return [String(n), 0]; };
  let out;
  const stage = STAGES[q.stage];
  if (!stage) {
    const model = options(info, 'UpscaleModelLoader', 'model_name')[0];
    out = model
      ? add('ImageUpscaleWithModel', { upscale_model: add('UpscaleModelLoader', { model_name: model }), image: ['1', 0] })
      : add('ImageScaleBy', { image: ['1', 0], upscale_method: 'lanczos', scale_by: 2 });
  } else {
    const base = JSON.parse(fs.readFileSync(path.join(require('./web.cjs').RES, 'workflows', '2_rough.json'), 'utf8'))[1].inputs.ckpt_name;
    const models = options(info, 'CheckpointLoaderSimple', 'ckpt_name');
    const ckpt = add('CheckpointLoaderSimple', { ckpt_name: models.includes(base) ? base : models.find((m) => /xl/i.test(m)) ?? models[0] });
    let model = ckpt, clip = [ckpt[0], 1];
    if (q.lora) {
      model = add('LoraLoader', { model, clip, lora_name: q.lora, strength_model: 0.85, strength_clip: 0.85 });
      clip = [model[0], 1];
    }
    const vae = [ckpt[0], 2];
    const scaled = add('ImageScaleToTotalPixels', { image: ['1', 0], upscale_method: 'lanczos', megapixels: 1, resolution_steps: 1 });
    const latent = add('KSampler', {
      model, latent_image: add('VAEEncode', { pixels: scaled, vae }),
      positive: add('CLIPTextEncode', { clip, text: stage.prompt }),
      negative: add('CLIPTextEncode', { clip, text: 'worst quality, low quality, watermark' }),
      seed: 1234, steps: 24, cfg: 6, sampler_name: 'euler', scheduler: 'normal', denoise: stage.denoise,
    });
    out = add('VAEDecode', { samples: latent, vae });
  }
  add('SaveImage', { images: out, filename_prefix: 'toonpro_batch' });
  const { prompt_id } = await (await post('/prompt', { prompt: w })).json();
  for (let i = 0; i < 900; i++) {
    await sleep(1000);
    const h = (await (await api('/history/' + prompt_id)).json())[prompt_id];
    if (!h) continue;
    const img = Object.values(h.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
    if (!img) throw new Error('생성 결과가 없습니다.');
    return Buffer.from(await (await api('/view?' + new URLSearchParams(img))).arrayBuffer());
  }
  throw new Error('시간 초과(15분)');
}

async function run(q) {
  try {
    const info = await (await api('/object_info')).json();
    const all = images(q.input);
    const target = (f) => path.join(q.output, `${f}.${q.stage}.png`);
    const todo = all.filter((f) => !fs.existsSync(target(f)));
    Object.assign(job, { total: all.length, done: all.length - todo.length });
    let spent = 0, count = 0, streak = 0;
    for (const f of todo) {
      while (job.paused) await sleep(500);
      const t = Date.now();
      try {
        const data = await render(path.join(q.input, f), q, info);
        fs.writeFileSync(target(f) + '.tmp', data);
        fs.renameSync(target(f) + '.tmp', target(f));
        job.done++; streak = 0;
      } catch (e) {
        job.failed.push(f); job.error = e.message;
        if (++streak >= 3) throw new Error('3장 연속 실패로 중단: ' + e.message);
      }
      await post('/free', { free_memory: true }).catch(() => {});
      spent += Date.now() - t; count++;
      job.eta = Math.ceil((spent / count + 1500) * (todo.length - count) / 60000);
      await sleep(1500);
    }
  } catch (e) { job.error = e.message; }
  job.running = false;
}

ipcMain.handle('tp:batch', async (_e, action, q = {}) => {
  if (action === 'pick') {
    const top = new BrowserWindow({ show: false, alwaysOnTop: true });
    app.focus({ steal: true });
    const r = await dialog.showOpenDialog(top, { properties: ['openDirectory', 'createDirectory'] });
    top.destroy();
    if (r.canceled) return null;
    allowed.add(r.filePaths[0]);
    return r.filePaths[0];
  }
  if (action === 'defaultOutput') {
    const dir = path.join(app.getPath('documents'), 'toonpro', String(q.work || '작품').replace(/[\\/:*?"<>|.]/g, '_'), '완성본');
    fs.mkdirSync(dir, { recursive: true });
    allowed.add(dir);
    return dir;
  }
  if (action === 'count') return images(check(q.dir)).length;
  if (action === 'open') return shell.openPath(check(q.dir));
  if (action === 'loras') return options(await (await api('/object_info/LoraLoader')).json(), 'LoraLoader', 'lora_name');
  if (action === 'start') {
    if (job.running) throw new Error('이미 작업 중입니다.');
    if (check(q.input) === check(q.output)) throw new Error('원고 폴더와 저장 폴더를 다르게 지정하세요.');
    if (!(q.stage in STAGES)) throw new Error('작업 단계를 선택하세요.');
    job = { running: true, paused: false, done: 0, total: 0, failed: [], eta: 0, error: '' };
    void run(q);
  }
  if (action === 'pause') job.paused = !job.paused;
  return job;
});
