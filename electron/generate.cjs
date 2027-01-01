// ComfyUI 그림 생성: workflows/2_rough.json을 바탕으로 참조 이미지(IP-Adapter)와 윤곽(ControlNet)을 덧붙입니다.
const { ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const URL_ = 'http://127.0.0.1:8188';
const STYLE = { conti: 'rough sketch, pencil sketch, storyboard, monochrome, greyscale', dessin: 'detailed pencil drawing, sketch, monochrome', lineart: 'clean lineart, ink, monochrome, white background', color: 'webtoon coloring, cel shading, detailed colors' };
const api = async (route, init) => {
  const r = await fetch(URL_ + route, { signal: AbortSignal.timeout(60000), ...init }).catch(() => { throw new Error('ComfyUI가 응답하지 않습니다.'); });
  if (!r.ok) throw new Error(`ComfyUI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
};
async function upload(buf) {
  const fd = new FormData();
  fd.append('image', new Blob([buf]), `toonpro_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`);
  return (await (await api('/upload/image', { method: 'POST', body: fd })).json()).name;
}

module.exports = (library, readIndex) => ipcMain.handle('tp:generate', async (_e, q) => {
  if (require('./heartbeat.cjs').permit('image') === false) throw new Error('그림 엔진은 신청하지 않은 서비스입니다.');
  const w = JSON.parse(fs.readFileSync(path.join(require('./web.cjs').RES, 'workflows', '2_rough.json'), 'utf8'));
  const info = await (await api('/object_info')).json();
  const options = (node, key) => info[node]?.input.required[key]?.[0] ?? [];
  const models = options('CheckpointLoaderSimple', 'ckpt_name');
  if (!models.includes(w[1].inputs.ckpt_name)) w[1].inputs.ckpt_name = models.find((m) => /xl/i.test(m)) ?? models[0];
  const items = readIndex(q.work), notes = [], refs = [], skipped = [];
  const style = items.find((i) => i.kind === 'style' && i.stage === q.label) ?? items.find((i) => i.kind === 'style' && i.stage === '전체');
  if (style && !q.lora && !q.styleRef) refs.push({ item: style, face: false, weight: 0.6 });
  for (const item of [...items].sort((a, b) => q.cast.indexOf(a.id) - q.cast.indexOf(b.id))) {
    const here = item.kind === 'characters' ? q.cast.includes(item.id) : item.kind === 'backgrounds' ? q.cut >= item.from && q.cut <= item.to : false;
    if (!here) continue;
    notes.push(item.note);
    for (const o of items.filter((x) => x.kind === 'outfits' && x.owner === item.id)) if (q.text.includes(o.name)) notes.push(o.note);
    refs.push({ item, face: item.kind === 'characters', weight: item.kind === 'characters' ? 0.7 : 0.35 });
  }
  w[2].inputs.text = [q.prompt, q.transform.prompt, ...notes.filter((n) => n && !/[가-힣]/.test(n)), STYLE[q.stage]].filter(Boolean).join(', ');
  if (q.stage === 'color') w[3].inputs.text = 'text, speech bubble, watermark, monochrome, greyscale, worst quality, low quality';
  if (q.negative) w[3].inputs.text += `, ${q.negative}`;
  const pc = require('./profile.cjs')();
  // 작품 규격 비율을 적용하되 화소 수는 이 PC 사양에 맞춘다
  const k = q.size ? Math.sqrt((pc.width * pc.height) / (q.size[0] * q.size[1])) : 1;
  const [width, height] = q.size ? q.size.map((v) => Math.round((v * k) / 64) * 64) : [pc.width, pc.height];
  Object.assign(w[4].inputs, { width, height, batch_size: 1 });
  w[5].inputs.seed = Math.floor(Math.random() * 1e9);

  let id = 10;
  const add = (class_type, inputs) => { w[++id] = { class_type, inputs }; return String(id); };
  const adapters = options('IPAdapterModelLoader', 'ipadapter_file').filter((m) => /sdxl/i.test(m));
  const vision = options('CLIPVisionLoader', 'clip_name').find((m) => /ViT-H/i.test(m));
  // 인물이 둘 이상이면 얼굴이 섞이지 않도록 화면을 좌우로 나눠 각자에게 적용합니다.
  const faces = refs.filter((r) => r.face);
  const region = (i) => {
    const part = Math.floor(width / faces.length);
    const none = add('SolidMask', { value: 0, width, height });
    const one = add('SolidMask', { value: 1, width: part, height });
    return [add('MaskComposite', { destination: [none, 0], source: [one, 0], x: i * part, y: 0, operation: 'add' }), 0];
  };
  let model = ['1', 0];
    // 정밀 학습 화풍: 학습에 쓴 체크포인트에 LoRA를 연결합니다.
    if (q.lora) {
      if (!models.includes(q.lora.base)) throw new Error(`학습에 사용한 모델이 없습니다: ${q.lora.base}`);
      w[1].inputs.ckpt_name = q.lora.base;
      const id = add('LoraLoader', { model, clip: ['1', 1], lora_name: q.lora.file, strength_model: q.lora.strength, strength_clip: q.lora.strength });
      model = [id, 0];
      w[2].inputs.clip = [id, 1];
      w[3].inputs.clip = [id, 1];
    }
    if (q.styleStrength) w[3].inputs.text += ', collage, multiple panels, grid';
  for (const ref of refs) {
      if (q.transform.styleWeight && (ref.face || ref.item.kind === 'style')) ref.weight = q.transform.styleWeight;
    const file = adapters.find((m) => /face/i.test(m) === ref.face);
    if (!info.IPAdapterAdvanced || !file || !vision) { skipped.push(ref.item.name); continue; }
    const image = add('LoadImage', { image: await upload(fs.readFileSync(path.join(library(q.work), ref.item.folder, ref.item.files[0]))) });
    model = [add('IPAdapterAdvanced', { ...(ref.face && faces.length > 1 && { attn_mask: region(faces.indexOf(ref)) }), model, ipadapter: [add('IPAdapterModelLoader', { ipadapter_file: file }), 0], clip_vision: [add('CLIPVisionLoader', { clip_name: vision }), 0], image: [image, 0], weight: ref.weight, weight_type: 'linear', combine_embeds: 'concat', start_at: 0, end_at: 1, embeds_scaling: 'V only' }), 0];
  }
  // 화풍 스튜디오의 대표 샘플을 화풍 참조로 적용
    const styleRef = q.styleRef;
    if (styleRef) {
      const file = adapters.find((m) => !/face/i.test(m));
      if (!info.IPAdapterAdvanced || !file || !vision) skipped.push('화풍 대표 샘플');
      else {
        // 샘플 여러 장은 하나로 묶어 평균 화풍으로 적용합니다.
        const samples = q.styleRefs?.length ? q.styleRefs : [styleRef];
        let image;
        for (const u of samples) {
          const one = add('LoadImage', { image: await upload(Buffer.from(u.split(',')[1], 'base64')) });
          image = image ? add('ImageBatch', { image1: [image, 0], image2: [one, 0] }) : one;
        }
        model = [add('IPAdapterAdvanced', { model, ipadapter: [add('IPAdapterModelLoader', { ipadapter_file: file }), 0], clip_vision: [add('CLIPVisionLoader', { clip_name: vision }), 0], image: [image, 0], weight: q.styleStrength || q.transform.styleWeight || 0.6, weight_type: 'linear', combine_embeds: samples.length > 1 ? 'average' : 'concat', start_at: 0, end_at: 1, embeds_scaling: 'V only' }), 0];
      }
    }
    w[5].inputs.model = model;

    const t = q.transform;
    const warnings = [];
    if (q.base && q.stage !== 'conti') {
      const src = add('LoadImage', { image: await upload(Buffer.from(q.base.split(',')[1], 'base64')) });
      const scaled = add('ImageScale', { image: [src, 0], upscale_method: 'lanczos', width: w[4].inputs.width, height: w[4].inputs.height, crop: 'disabled' });
      w[5].inputs.latent_image = [add('VAEEncode', { pixels: [scaled, 0], vae: ['1', 2] }), 0];
      // 채색 단계는 색이 입혀지도록 0.7 이상으로 둡니다.
      w[5].inputs.denoise = q.stage === 'color' ? Math.max(t.denoise, 0.7) : t.denoise;
      const nets = options('ControlNetLoader', 'control_net_name');
      const union = nets.find((m) => /union/i.test(m));
      const canny = nets.find((m) => /canny|lineart/i.test(m));
      const PRE = { softedge: ['HEDPreprocessor', 'PiDiNetPreprocessor', 'TEEDPreprocessor'], openpose: ['DWPreprocessor', 'OpenposePreprocessor'] };
      for (const c of t.controls) {
        let type = c.type;
        let pre = type === 'lineart' ? 'Canny' : PRE[type].find((n) => info[n]);
        let net = type === 'lineart' ? (canny ?? union) : (nets.find((m) => (type === 'openpose' ? /openpose/i : /softedge|hed/i).test(m)) ?? union);
        if (!pre || !net) {
          warnings.push(`${type} 도구가 없어 ${type === 'openpose' ? '건너뜁니다' : '윤곽선(Canny)으로 대신합니다'}`);
          if (type === 'openpose') continue;
          type = 'lineart'; pre = 'Canny'; net = canny ?? union;
        }
        if (!net) continue;
        const edge = add(pre, pre === 'Canny' ? { image: [src, 0], low_threshold: 0.2, high_threshold: 0.6 } : { image: [src, 0] });
        let loader = add('ControlNetLoader', { control_net_name: net });
        if (net === union) loader = add('SetUnionControlNetType', { control_net: [loader, 0], type: { openpose: 'openpose', softedge: 'hed/pidi/scribble/ted', lineart: 'canny/lineart/anime_lineart/mlsd' }[type] });
        const apply = add('ControlNetApplyAdvanced', { positive: w[5].inputs.positive, negative: w[5].inputs.negative, control_net: [loader, 0], image: [edge, 0], strength: c.strength, start_percent: 0, end_percent: 1 });
        w[5].inputs.positive = [apply, 0];
        w[5].inputs.negative = [apply, 1];
      }
    }
  const { prompt_id } = await (await api('/prompt', { method: 'POST', body: JSON.stringify({ prompt: w, client_id: q.clientId }) })).json();
  const limit = Date.now() + 10 * 60000;
  while (Date.now() < limit) {
    await new Promise((r) => setTimeout(r, 1000));
    const job = (await (await api(`/history/${prompt_id}`)).json())[prompt_id];
    if (!job) continue;
    const failed = job.status?.messages?.find((m) => m[0] === 'execution_error')?.[1];
    if (failed) throw new Error(`${failed.node_type} 노드 오류: ${String(failed.exception_message).slice(0, 200)}`);
    const out = Object.values(job.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
    if (!out) throw new Error('완성된 이미지가 없습니다. engine.log를 확인해 주세요.');
    const png = Buffer.from(await (await api(`/view?${new URLSearchParams(out)}`)).arrayBuffer());
    return { url: `data:image/png;base64,${png.toString('base64')}`, skipped, warnings };
  }
  throw new Error('10분 안에 끝나지 않았습니다.');
});
