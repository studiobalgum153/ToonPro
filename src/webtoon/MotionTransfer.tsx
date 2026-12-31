// 참고 영상의 관절·깊이를 추출해 만화 캐릭터 애니메이션(MP4)으로 변환
import { useEffect, useState } from 'react';
import { rpc } from './bridge';
import { FloatWindow } from './FloatWindow';
import { activeArtStyle } from './StylePresets';
import type { Extra } from './ExtraEngines';

const API = 'http://127.0.0.1:8188';
async function call(path: string, init?: RequestInit) {
  const r = await fetch(API + path, init);
  if (!r.ok) throw new Error(`그림 엔진 오류 ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}
async function upload(f: File) {
  const body = new FormData();
  body.append('image', f, `tp_${Date.now()}_${f.name.replace(/[^\w.]/g, '_')}`);
  return (await call('/upload/image', { method: 'POST', body })).name as string;
}

async function generate(video: File, character: File, text: string, frames: number) {
  const art = await activeArtStyle('color');
  const info = await call('/object_info');
  const missing = ['VHS_LoadVideo', 'VHS_VideoCombine', 'DWPreprocessor', 'MiDaS-DepthMapPreprocessor', 'ADE_AnimateDiffLoaderGen1', 'IPAdapterAdvanced'].filter((n) => !info[n]);
  if (missing.length) throw new Error(`노드가 없습니다: ${missing.join(', ')}. 모션 엔진 설치 후 그림 엔진을 다시 시작해 주세요.`);
  const ckpts: string[] = info.CheckpointLoaderSimple.input.required.ckpt_name[0];
  const base = art?.lora?.base ?? ckpts.find((m) => /xl/i.test(m));
  if (!base || !/xl|pony|illustrious|noob|animagine/i.test(base)) throw new Error('모션 전이는 SDXL 그림 모델(및 SDXL로 학습한 화풍)이 필요합니다.');
  const w: Record<string, { class_type: string; inputs: object }> = {};
  let n = 0;
  const add = (class_type: string, inputs: object): [string, number] => { w[++n] = { class_type, inputs }; return [String(n), 0]; };
  const out = (node: [string, number], i: number): [string, number] => [node[0], i];
  const ckpt = add('CheckpointLoaderSimple', { ckpt_name: base });
  let model = ckpt, clip = out(ckpt, 1);
  if (art?.lora) {
    const l = add('LoraLoader', { model, clip, lora_name: art.lora.file, strength_model: 0.85, strength_clip: 0.85 });
    model = l; clip = out(l, 1);
  }
  const ip = add('IPAdapterAdvanced', { model, ipadapter: add('IPAdapterModelLoader', { ipadapter_file: 'ip-adapter-plus_sdxl_vit-h.safetensors' }), clip_vision: add('CLIPVisionLoader', { clip_name: 'CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors' }), image: add('LoadImage', { image: await upload(character) }), weight: 0.8, weight_type: 'linear', combine_embeds: 'concat', start_at: 0, end_at: 1, embeds_scaling: 'V only' });
  const src = add('VHS_LoadVideo', { video: await upload(video), force_rate: 8, force_size: 'Disabled', custom_width: 512, custom_height: 768, frame_load_cap: frames, skip_first_frames: 0, select_every_nth: 1 });
  let pos = add('CLIPTextEncode', { clip, text: ['masterpiece, 2d anime, cel shading', art?.lora?.trigger, art?.lora?.focus, text].filter(Boolean).join(', ') });
  let neg = add('CLIPTextEncode', { clip, text: 'photo, realistic, 3d, bad anatomy, extra limbs' });
  const guides = [
    ['controlnet-openpose-sdxl.safetensors', add('DWPreprocessor', { image: src, detect_hand: 'enable', detect_body: 'enable', detect_face: 'enable', resolution: 768 }), 0.9],
    ['controlnet-depth-sdxl.safetensors', add('MiDaS-DepthMapPreprocessor', { image: src, a: 6.28, bg_threshold: 0.1, resolution: 768 }), 0.4],
  ] as const;
  for (const [name, image, strength] of guides) {
    const c = add('ControlNetApplyAdvanced', { positive: pos, negative: neg, control_net: add('ControlNetLoader', { control_net_name: name }), image, strength, start_percent: 0, end_percent: 0.8 });
    pos = c; neg = out(c, 1);
  }
  const anim = add('ADE_AnimateDiffLoaderGen1', { model: ip, model_name: 'mm_sdxl_v10_beta.ckpt', beta_schedule: 'linear (AnimateDiff-SDXL)' });
  const latent = add('EmptyLatentImage', { width: 512, height: 768, batch_size: frames });
  const sampled = add('KSampler', { model: anim, positive: pos, negative: neg, latent_image: latent, seed: Math.floor(Math.random() * 1e9), steps: 22, cfg: 6.5, sampler_name: 'euler_ancestral', scheduler: 'normal', denoise: 1 });
  const images = add('VAEDecode', { samples: sampled, vae: out(ckpt, 2) });
  const [end] = add('VHS_VideoCombine', { images, frame_rate: 8, loop_count: 0, filename_prefix: 'toonpro_motion', format: 'video/h264-mp4', pingpong: false, save_output: true, pix_fmt: 'yuv420p', crf: 19 });
  const { prompt_id } = await call('/prompt', { method: 'POST', body: JSON.stringify({ prompt: w }) });
  for (let i = 0; i < 1800; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const h = (await call(`/history/${prompt_id}`))[prompt_id];
    if (h?.status?.status_str === 'error') throw new Error('생성 실패. 그래픽 메모리가 부족하면 길이를 줄여 주세요.');
    const file = h?.outputs?.[end]?.gifs?.[0];
    if (file) return `${API}/view?${new URLSearchParams(file)}`;
  }
  throw new Error('시간이 초과되었습니다.');
}

export function MotionTransfer() {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [video, setVideo] = useState<File>();
  const [character, setCharacter] = useState<File>();
  const [text, setText] = useState('');
  const [frames, setFrames] = useState(16);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState('');
  useEffect(() => {
    const check = () => void rpc('engineList').then((l: Extra[]) => setReady(l.some((e) => e.id === 'motion' && e.installed && e.on && e.unlocked)), () => setReady(false));
    check(); const t = setInterval(check, 10000); return () => clearInterval(t);
  }, []);
  if (!ready) return null;
  const run = async () => {
    setBusy(true); setResult(''); setMsg('변환 중입니다. 몇 분 이상 걸릴 수 있습니다.');
    try { setResult(await generate(video!, character!, text, frames)); setMsg('완료했습니다.'); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return <>
    <button className="tp-chip" onClick={() => setOpen(true)}>모션 전이</button>
    <FloatWindow open={open} title="모션 전이" onClose={() => setOpen(false)}>
      <div className="tp-modal">
        <label>① 움직임 참고 동영상<input type="file" accept="video/mp4,video/webm" onChange={(e) => setVideo(e.target.files?.[0])} /></label>
        <label>② 만화 캐릭터 이미지<input type="file" accept="image/*" onChange={(e) => setCharacter(e.target.files?.[0])} /></label>
        <p>4-2에서 켠 학습 화풍이 함께 적용됩니다.</p>
        <input style={{ width: '100%' }} placeholder="running, city street" value={text} onChange={(e) => setText(e.target.value)} />
        <select value={frames} onChange={(e) => setFrames(+e.target.value)}><option value={16}>2초</option><option value={32}>4초</option></select>
        <button className="tp-chip on" disabled={busy || !video || !character} onClick={() => void run()}>MP4로 변환</button>
        <p role="status">{msg}</p>
        {result && <><video src={result} controls loop style={{ width: '100%' }} /><a href={result} target="_blank" rel="noreferrer">MP4 열기·저장</a></>}
      </div>
    </FloatWindow>
  </>;
}
