// 웹/PWA에서 내 PC의 ComfyUI(8188)와 직접 통신합니다. electron/generate.cjs의 브라우저판입니다.
import workflow from '../../workflows/2_rough.json';
import * as db from './storage';
import { comfyUrl } from './ComfyHelper';
import type { Item, Meta, Status } from './Engine';

const STYLE: Record<string, string> = { conti: 'rough sketch, pencil sketch, storyboard, monochrome, greyscale', dessin: 'detailed pencil drawing, sketch, monochrome', lineart: 'clean lineart, ink, monochrome, white background', color: 'webtoon coloring, cel shading, detailed colors' };
type Stored = Meta & { id: string; images: string[] };
const load = async (work: string) => (await db.loadMeta<Stored[]>(`sources:${work}`)) ?? [];
const view = (list: Stored[]): Item[] => list.map(({ images, ...m }) => ({ ...m, thumbs: images }));
const api = async (route: string, init?: RequestInit) => {
  const r = await fetch(comfyUrl() + route, init);
  if (!r.ok) throw new Error(`ComfyUI ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
};
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = () => no(f.error); f.readAsDataURL(b); });
async function upload(url: string) {
  const body = new FormData();
  body.append('image', await (await fetch(url)).blob(), `toonpro_${crypto.randomUUID()}.png`);
  return (await (await api('/upload/image', { method: 'POST', body })).json()).name as string;
}
const pick = () => new Promise<File[]>((ok) => {
  const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'image/png,image/jpeg' });
  i.onchange = () => ok([...(i.files ?? [])]);
  i.oncancel = () => ok([]);
  i.click();
});

export const webTp = {
  status: (): Promise<Status> => fetch(`${comfyUrl()}/system_stats`, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? 'connected' as const : 'missing' as const), () => 'missing' as const),
  items: async (work: string) => view(await load(work)),
  addItem: async (work: string, meta: Meta) => {
    const images = await Promise.all((await pick()).map(dataUrl));
    const list = await load(work);
    if (images.length) { list.push({ ...meta, id: crypto.randomUUID(), images }); await db.saveMeta(`sources:${work}`, list); }
    return view(list);
  },
  removeItem: async (work: string, id: string) => {
    const list = (await load(work)).filter((x) => x.id !== id);
    await db.saveMeta(`sources:${work}`, list);
    return view(list);
  },
  generate: async (q: { work: string; stage: string; label: string; text: string; cut: number; prompt: string; base: string }) => {
    const w: any = structuredClone(workflow);
    const info = await (await api('/object_info')).json();
    const options = (node: string, key: string): string[] => info[node]?.input.required[key]?.[0] ?? [];
    const models = options('CheckpointLoaderSimple', 'ckpt_name');
    if (!models.length) throw new Error('그림 모델이 없습니다. models/checkpoints 폴더를 확인해 주세요.');
    if (!models.includes(w[1].inputs.ckpt_name)) w[1].inputs.ckpt_name = models.find((m) => /xl/i.test(m)) ?? models[0];
    const items = await load(q.work), notes: string[] = [], skipped: string[] = [];
    const refs: { item: Stored; face: boolean; weight: number }[] = [];
    const style = items.find((i) => i.kind === 'style' && i.stage === q.label) ?? items.find((i) => i.kind === 'style' && i.stage === '전체');
    if (style) refs.push({ item: style, face: false, weight: 0.6 });
    for (const item of items) {
      const here = item.kind === 'characters' ? q.text.includes(item.name) : item.kind === 'backgrounds' && q.cut >= item.from! && q.cut <= item.to!;
      if (!here) continue;
      notes.push(item.note);
      for (const o of items.filter((x) => x.kind === 'outfits' && x.owner === item.id && q.text.includes(x.name))) { notes.push(o.note); refs.push({ item: o, face: false, weight: 0.3 }); }
      refs.push({ item, face: item.kind === 'characters', weight: item.kind === 'characters' ? 0.7 : 0.35 });
    }
    w[2].inputs.text = [q.prompt, ...notes.filter((n) => n && !/[가-힣]/.test(n)), STYLE[q.stage]].filter(Boolean).join(', ');
    if (q.stage === 'color') w[3].inputs.text = 'text, speech bubble, watermark, monochrome, greyscale, worst quality, low quality';
    const vram = (await (await api('/system_stats')).json()).devices?.[0]?.vram_total ?? 0;
    const high = vram >= 10 * 2 ** 30;
    Object.assign(w[4].inputs, { width: high ? 832 : 640, height: high ? 1216 : 960, batch_size: 1 });
    w[5].inputs.seed = Math.floor(Math.random() * 1e9);
    let id = 10;
    const add = (class_type: string, inputs: object) => { w[++id] = { class_type, inputs }; return String(id); };
    const adapters = options('IPAdapterModelLoader', 'ipadapter_file').filter((m) => /sdxl/i.test(m));
    const vision = options('CLIPVisionLoader', 'clip_name').find((m) => /ViT-H/i.test(m));
    let model: [string, number] = ['1', 0];
    for (const ref of refs) {
      const file = adapters.find((m) => /face/i.test(m) === ref.face);
      if (!info.IPAdapterAdvanced || !file || !vision) { skipped.push(ref.item.name); continue; }
      const image = add('LoadImage', { image: await upload(ref.item.images[0]!) });
      model = [add('IPAdapterAdvanced', { model, ipadapter: [add('IPAdapterModelLoader', { ipadapter_file: file }), 0], clip_vision: [add('CLIPVisionLoader', { clip_name: vision }), 0], image: [image, 0], weight: ref.weight, weight_type: 'linear', combine_embeds: 'concat', start_at: 0, end_at: 1, embeds_scaling: 'V only' }), 0];
    }
    w[5].inputs.model = model;
    const canny = options('ControlNetLoader', 'control_net_name').find((m) => /canny/i.test(m));
    if (q.base && q.stage !== 'conti' && canny) {
      const image = add('LoadImage', { image: await upload(q.base) });
      const edge = add('Canny', { image: [image, 0], low_threshold: 0.2, high_threshold: 0.6 });
      const apply = add('ControlNetApplyAdvanced', { positive: ['2', 0], negative: ['3', 0], control_net: [add('ControlNetLoader', { control_net_name: canny }), 0], image: [edge, 0], strength: q.stage === 'dessin' ? 0.5 : 0.8, start_percent: 0, end_percent: 1 });
      w[5].inputs.positive = [apply, 0];
      w[5].inputs.negative = [apply, 1];
    }
    const { prompt_id } = await (await api('/prompt', { method: 'POST', body: JSON.stringify({ prompt: w }) })).json();
    for (let i = 0; i < 450; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const job = (await (await api(`/history/${prompt_id}`)).json())[prompt_id];
      if (!job) continue;
      const out = job.outputs?.['7']?.images?.[0];
      if (!out) throw new Error('그리기에 실패했습니다. ComfyUI 창의 오류를 확인해 주세요.');
      return { url: await dataUrl(await (await api(`/view?${new URLSearchParams(out)}`)).blob()), skipped };
    }
    throw new Error('15분 안에 끝나지 않았습니다.');
  },
};
