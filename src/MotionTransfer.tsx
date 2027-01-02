// 참고 영상의 관절·깊이를 추출해 만화 캐릭터 애니메이션(MP4)으로 변환
import { useEffect, useMemo, useRef, useState } from 'react';
import { rpc } from './bridge';
import { FloatWindow } from './FloatWindow';
import { activeArtStyle } from './StylePresets';
import { useClips, VoiceCasting } from './Cast';
import { compositeCut } from './render';
import { useStudio } from './store';
import { SpecDialog, useSpecSize } from './SpecSize';
import { useSaved } from './Shell';
import { H, W } from './types';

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

async function generate(video: File, character: File, text: string, frames: number, fps = 8, wide = false) {
  const [gw, gh] = wide ? [768, 512] : [512, 768];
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
  const src = add('VHS_LoadVideo', { video: await upload(video), force_rate: fps, force_size: 'Disabled', custom_width: gw, custom_height: gh, frame_load_cap: frames, skip_first_frames: 0, select_every_nth: 1 });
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
  const latent = add('EmptyLatentImage', { width: gw, height: gh, batch_size: frames });
  const sampled = add('KSampler', { model: anim, positive: pos, negative: neg, latent_image: latent, seed: Math.floor(Math.random() * 1e9), steps: 22, cfg: 6.5, sampler_name: 'euler_ancestral', scheduler: 'normal', denoise: 1 });
  const images = add('VAEDecode', { samples: sampled, vae: out(ckpt, 2) });
  const [end] = add('VHS_VideoCombine', { images, frame_rate: fps, loop_count: 0, filename_prefix: 'toonpro_motion', format: 'video/h264-mp4', pingpong: false, save_output: true, pix_fmt: 'yuv420p', crf: 19 });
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

const MOTIONS = ['머리카락 흩날림', '눈 깜빡임 / 숨쉬기', '달리기', '걷기', '놀람', '타격 이펙트'];
const CAMERAS = ['고정', '천천히 줌인', '좌우 패닝', '충격 흔들림'];
type Pt = { x: number; y: number };
type Arrow = Pt & { dx: number; dy: number };
const MOODS: [string, number, string][] = [['잔잔한 감성', 0.6, '천천히 줌인'], ['긴박한 액션', 1.6, '충격 흔들림'], ['코믹 / 과장', 2, '좌우 패닝'], ['미스터리', 0.4, '천천히 줌인']];
const KINDS = [['character', '캐릭터 (선화 / 밑색 / 명암)'], ['background', '배경'], ['effect', '효과 / 이펙트'], ['dialogue', '손글씨 / 말풍선']] as const;

export function MotionTransfer() {
  const s = useStudio();
  const clips = useClips();
  const view = useRef<HTMLCanvasElement>(null);
  const token = useRef(0);
  const [motion, setMotion] = useState<string[]>(['눈 깜빡임 / 숨쉬기']);
  const [camera, setCamera] = useState('천천히 줌인');
  const [lip, setLip] = useState(true);
  const [fps, setFps] = useState(12);
  const [power, setPower] = useState(1);
  const [mood, setMood] = useState('');
  const [speaker, setSpeaker] = useState('');
  const [snap, setSnap] = useState(true);
  const [now, setNow] = useState(0);
  const [pct, setPct] = useState<number>();
  const [drag, setDrag] = useState<Arrow>();
  // 가로/세로는 작품 규격을 따릅니다. 웹툰(세로 스크롤) 규격은 덮어쓰지 않고 콘솔 화면만 바꿉니다.
  const size = useSpecSize('애니메이션');
  const [localWide, setLocalWide] = useState(false);
  const wide = size.scroll ? localWide : size.wide;
  const [setup, setSetup] = useState(false);
  const faceBefore = useRef<Pt[]>([]);
  const lastDown = useRef(0);
  const setWide = (v: boolean) => {
    if (v === wide) return;
    if (size.scroll) { setLocalWide(v); setMsg('웹툰 규격은 그대로 두고 콘솔 화면 비율만 바꿉니다.'); }
    else if (size.saved && size.spec.w !== size.spec.h) size.swap();
    else size.apply(v ? 1920 : 1080, v ? 1080 : 1920);
  };
  const [split, setSplit] = useState<string[]>();
  const [face, setFace] = useState<Pt[]>([]);
  const [bgm, setBgm] = useState<File>();
  const [video, setVideo] = useState<File>();
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const cut = s.cut;
  const [arrows, setArrows] = useSaved<Record<string, Arrow[]>>(`tp.motion.${s.doc.title}`, {});
  const mineArrows = (cut && arrows[cut.id]) || [];
  const leaves = cut?.nodes.filter((n) => n.kind === 'layer') ?? [];
  const kindOf = (id: string) => { let n = cut?.nodes.find((x) => x.id === id); while (n && !n.targetKind) { const up = n.parentId; n = cut?.nodes.find((x) => x.id === up); } return n?.targetKind; };
  const bg = split ?? leaves.filter((n) => kindOf(n.id) === 'background' || /배경|조명|background|bg/i.test(n.name)).map((n) => n.id);
  useEffect(() => () => { token.current++; }, []);
  useEffect(() => { setSplit(undefined); setFace([]); }, [cut?.id]);

  const layers = () => {
    const make = (isBg: boolean) => {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      if (cut) compositeCut(c.getContext('2d')!, cut, s.layers, { paper: isBg, skip: new Set(leaves.filter((n) => bg.includes(n.id) !== isBg).map((n) => n.id)) });
      return c;
    };
    return [make(true), make(false)] as const;
  };

  const draw = (ctx: CanvasRenderingContext2D, [back, front]: readonly [HTMLCanvasElement, HTMLCanvasElement], t: number, total: number, level: number) => {
    const { width, height } = ctx.canvas, k = Math.max(width / W, height / H), has = (m: string) => motion.includes(m);
    const layer = (img: HTMLCanvasElement, depth: number, isChar: boolean) => {
      ctx.save(); ctx.translate(width / 2, height / 2);
      if (camera === '천천히 줌인') ctx.scale(1 + 0.15 * depth * (t / total), 1 + 0.15 * depth * (t / total));
      if (camera === '좌우 패닝') { ctx.scale(1.12, 1.12); ctx.translate((t / total - 0.5) * 0.1 * width * depth, 0); }
      if (camera === '충격 흔들림' && t < 0.6) ctx.translate(Math.sin(t * 90) * 20 * depth, Math.cos(t * 70) * 14 * depth);
      ctx.scale(k, k);
      if (isChar) {
        if (has('눈 깜빡임 / 숨쉬기')) ctx.scale(1, 1 + Math.sin(t * 2.5) * 0.006 * power);
        if (has('걷기')) ctx.translate(0, -Math.abs(Math.sin(t * 5)) * 10 * power);
        if (has('달리기')) { ctx.translate(Math.sin(t * 9) * 6, -Math.abs(Math.sin(t * 9)) * 24 * power); ctx.rotate(0.03); }
        if (has('놀람') && t < 0.5) ctx.translate(0, -Math.sin((t / 0.5) * Math.PI) * 40);
      }
      ctx.translate(-W / 2, -H / 2);
      if (isChar && has('머리카락 흩날림')) for (let y = 0; y < H; y += 6) ctx.drawImage(img, 0, y, W, 6, Math.sin(t * 5 + y / 60) * 4 * power, y, W, 6);
      else ctx.drawImage(img, 0, 0);
      // 모션 브러시: 화살표 시작점 주변을 화살표 방향으로 흔듭니다.
      if (isChar) for (const a of mineArrows) {
        const m = (0.5 - 0.5 * Math.cos(t * 4)) * 0.35 * power;
        if (m < 0.01) continue;
        ctx.save(); ctx.beginPath(); ctx.arc(a.x, a.y, Math.max(50, Math.hypot(a.dx, a.dy)), 0, 7); ctx.clip();
        ctx.drawImage(img, a.dx * m, a.dy * m); ctx.restore();
      }
      // 찍어 둔 위치(눈, 눈, 입)에 눈 깜빡임과 입 모양을 덧그립니다.
      if (isChar && lip) {
        ctx.fillStyle = '#3a1c1c';
        const mouth = face[2];
        if (mouth && level > 0.02) { ctx.beginPath(); ctx.ellipse(mouth.x, mouth.y, W * 0.018, W * 0.004 + Math.min(1, level * 5) * W * 0.016, 0, 0, 7); ctx.fill(); }
        if (has('눈 깜빡임 / 숨쉬기') && t % 3 > 2.85) for (const e of face.slice(0, 2)) { ctx.fillRect(e.x - W * 0.02, e.y - 3, W * 0.04, 6); }
      }
      ctx.restore();
    };
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    layer(back, 0.4, false); layer(front, 1, true);
    if (has('타격 이펙트') && t < 0.4) {
      ctx.strokeStyle = '#111'; ctx.lineWidth = 6;
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283, r = Math.max(width, height); ctx.beginPath(); ctx.moveTo(width / 2 + Math.cos(a) * r * 0.3, height / 2 + Math.sin(a) * r * 0.3); ctx.lineTo(width / 2 + Math.cos(a) * r, height / 2 + Math.sin(a) * r); ctx.stroke(); }
    }
  };

  const play = async (record: boolean, fps: number) => {
    const c = view.current;
    if (!c || !cut) return;
    const mine = clips.filter((x) => x.cutId === cut.id), run = ++token.current;
    const total = Math.max(cut.sec ?? 2, mine.reduce((a, x) => a + x.sec + 0.2, 0));
    const type = ['video/mp4', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m))!;
    const ac = new AudioContext(), out = ac.createMediaStreamDestination(), meter = ac.createAnalyser(), wave = new Float32Array(meter.fftSize);
    setBusy(true);
    try {
      meter.connect(out); meter.connect(ac.destination);
      const source = async (b: Blob, gain: number, to: AudioNode, at: number) => {
        const src = ac.createBufferSource(), g = ac.createGain(); g.gain.value = gain;
        src.buffer = await ac.decodeAudioData(await b.arrayBuffer()); src.connect(g); g.connect(to);
        return () => src.start(ac.currentTime + at);
      };
      let at = 0;
      const starts = [], spans: { who: string; end: number }[] = [];
      for (const x of mine) { starts.push(await source(x.blob, 1, meter, at)); at += x.sec + 0.2; spans.push({ who: x.who, end: at }); }
      if (bgm) { const mix = ac.createGain(); mix.connect(out); mix.connect(ac.destination); starts.push(await source(bgm, 0.25, mix, 0)); }
      const parts = layers(), ctx = c.getContext('2d')!, chunks: Blob[] = [];
      const rec = record ? new MediaRecorder(new MediaStream([...c.captureStream(fps).getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: type }) : null;
      if (rec) { rec.ondataavailable = (e) => chunks.push(e.data); rec.start(); }
      await ac.resume(); starts.forEach((f) => f());
      const begin = performance.now();
      for (let t = 0; t < total && run === token.current; t = (performance.now() - begin) / 1000) {
        meter.getFloatTimeDomainData(wave);
        const talking = !speaker || spans.find((p) => t < p.end)?.who === speaker;
        setNow(t);
        draw(ctx, parts, t, total, talking ? Math.hypot(...wave) / Math.sqrt(wave.length) : 0);
        await new Promise((ok) => setTimeout(ok, 1000 / fps));
      }
      if (rec && run !== token.current) rec.stop();
      else if (rec) {
        await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
        const url = URL.createObjectURL(new Blob(chunks, { type })), ext = type.endsWith('mp4') ? 'mp4' : 'webm';
        Object.assign(document.createElement('a'), { href: url, download: `${s.doc.title}_${cut.name}.${ext}` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setMsg(ext === 'mp4' ? 'MP4를 저장했습니다.' : '이 브라우저는 MP4 녹화를 지원하지 않아 WebM으로 저장했습니다.');
      }
    } catch (e) { setMsg((e as Error).message); }
    void ac.close(); setBusy(false);
  };

  const transfer = async () => {
    setBusy(true); setResult(''); setMsg('뼈대 움직임을 추출해 변환 중입니다. 몇 분 이상 걸립니다.');
    try {
      const blob = await new Promise<Blob>((ok, no) => layers()[1].toBlob((b) => (b ? ok(b) : no(new Error('캐릭터 레이어가 없습니다.')))));
      setResult(await generate(video!, new File([blob], 'character.png', { type: 'image/png' }), [...motion, ...mineArrows.map((a) => `moving ${Math.abs(a.dx) > Math.abs(a.dy) ? (a.dx > 0 ? 'right' : 'left') : a.dy > 0 ? 'down' : 'up'}`)].join(', '), 16, fps, wide)); setMsg('완료했습니다.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const total = Math.max(cut?.sec ?? 2, clips.filter((x) => x.cutId === cut?.id).reduce((a, x) => a + x.sec + 0.2, 0));
  const [w, h] = wide ? [1920, 1080] : [1080, 1920];
  const k = Math.max(w / W, h / H);
  const still = (t: number) => { token.current++; setBusy(false); setNow(t); const c = view.current; if (c && cut) draw(c.getContext('2d')!, layers(), t, total, 0); };
  useEffect(() => { still(0); }, [cut, s.layers, wide]);
  // 성우 대사 길이에 맞춰 컷 길이를 자동 동기화합니다.
  useEffect(() => {
    for (const c of s.scene?.cuts ?? []) {
      const sec = Math.ceil(clips.filter((x) => x.cutId === c.id).reduce((a, x) => a + x.sec + 0.2, 0) * 10) / 10;
      if (sec && c.sec !== sec) s.updateCut('대사 길이 동기화', c.id, (x) => ({ ...x, sec }), false);
    }
  }, [clips]);
  const thumbs = useMemo(() => (s.scene?.cuts ?? []).map((c) => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; compositeCut(cv.getContext('2d')!, c, s.layers, {}); const m = document.createElement('canvas'); m.width = wide ? 192 : 108; m.height = wide ? 108 : 192; const z = Math.max(m.width / W, m.height / H); m.getContext('2d')!.drawImage(cv, (m.width - W * z) / 2, (m.height - H * z) / 2, W * z, H * z); /* 가운데 캔버스와 같은 비율·자르기 */ return { c, url: m.toDataURL() }; }), [s.scene, s.layers, wide]);
  const autoSplit = () => {
    const ids = leaves.filter((n) => kindOf(n.id) === 'background' || /배경|조명|background|bg/i.test(n.name)).map((n) => n.id);
    setSplit(ids); setCamera('천천히 줌인');
    setMsg(ids.length ? `배경 ${ids.length}개 / 캐릭터 ${leaves.length - ids.length}개 레이어로 분리했습니다.` : '배경 레이어가 없습니다. 한 장으로 합쳐진 그림은 자동 분리할 수 없습니다.');
  };
  const install = async () => {
    setPct(0); setMsg('애니메이션 엔진을 설치합니다. 수 GB를 받으므로 창을 닫지 마세요.');
    const off = window.tpProgress?.((p: { pct: number; message: string }) => { setPct(p.pct); setMsg(p.message); });
    try { await rpc('engineInstall', ['motion']); setPct(100); setMsg('설치 완료. 그림 엔진(8188)을 다시 연결합니다.');
      await rpc('restart').then(() => setMsg('설치 완료. 그림 엔진을 다시 시작했습니다.'), () => setMsg('설치 완료. 그림 엔진은 직접 다시 시작해 주세요.')); }
    catch (e) { setPct(undefined); setMsg(`설치 실패: ${(e as Error).message}`); }
    off?.();
  };
  const at = (e: React.PointerEvent<SVGSVGElement>) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse()); return { x: (p.x - w / 2) / k + W / 2, y: (p.y - h / 2) / k + H / 2 }; };
  const release = () => {
    if (!drag || !cut) return;
    if (Math.hypot(drag.dx, drag.dy) > 20) setArrows({ ...arrows, [cut.id]: [...mineArrows, drag] });
    else if (lip) { const next = face.length >= 3 ? [drag] : [...face, drag]; setFace(next); setMsg(next.length < 3 ? `다음 위치를 클릭하세요: ${['왼쪽 눈', '오른쪽 눈', '입'][next.length]}` : '얼굴 위치를 지정했습니다.'); }
    setDrag(undefined);
  };
  const seek = (t: number) => {
    let end = 0;
    const edges = [0, ...clips.filter((x) => x.cutId === cut?.id).map((x) => (end += x.sec + 0.2)), total];
    still((snap && edges.find((e) => Math.abs(e - t) < 0.25)) || t);
  };
  const chip = (on: boolean) => 'tp-chip ' + (on ? 'on' : '');
  const row = 'flex flex-wrap items-center gap-1';
  const pane = 'min-w-0 space-y-2 overflow-y-auto rounded-lg border bg-card p-2';
  const track = (name: string, items: { key: string; label: string; sec: number }[]) => <div className="flex items-center gap-1"><b className="w-40 shrink-0">{name}</b><div className="flex h-7 flex-1 overflow-hidden rounded border">{items.map((i) => <span key={i.key} title={i.label} className="truncate border-r bg-muted px-1 leading-7" style={{ width: `${(i.sec / total) * 100}%` }}>{i.label}</span>)}</div></div>;

  return <section className="tp-director space-y-2 text-xs">
    <style>{`.tp-main:has(.tp-director)>:is(.side,.tp-rsplit,.tp-rsplit-left){display:none}
.tp-director{container-type:inline-size;width:100%;max-width:100%;min-width:0;overflow-x:hidden}
.tp-director *{min-width:0;box-sizing:border-box}
.tp-director input,.tp-director select,.tp-director video{max-width:100%}
.tp-director select{width:auto!important}
.tp-director button{white-space:normal}
.tp-main:has(.tp-director)>.tp-canvas{min-width:0;max-width:100%;overflow:hidden}
.tp-canvas .tp-director{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden}
.tp-dir-grid{display:grid;width:100%;gap:8px;grid-template-columns:minmax(0,1fr)}
/* 좌우 패널을 비율로 잡아 합이 콘솔 폭을 넘지 않게 합니다. */
@container (min-width:640px){.tp-dir-grid{height:62vh;grid-template-columns:minmax(0,22%) minmax(0,1fr) minmax(0,27%)}}
.tp-director .tp-dir-grid>*{overflow-x:hidden;overflow-wrap:anywhere}`}</style>
    <div className={row}><b>🎞️ 2D 애니메이션 디렉터</b><button className="tp-chip" disabled={pct !== undefined && pct < 100} onClick={() => void install()}>엔진 원클릭 설치</button>{pct !== undefined && <><progress max={100} value={pct} />{pct}%</>}<span role="status">{msg}</span></div>
    <div className="tp-dir-grid">
      <div className={pane}><b>소스 및 레이어 분리</b>
        <button className="tp-chip on w-full" disabled={!cut} onClick={autoSplit}>⚡ 배경 / 캐릭터 자동 분리</button>
        <div className="flex gap-1 overflow-x-auto">{thumbs.map(({ c, url }, i) => <button key={c.id} className={chip(c.id === cut?.id)} style={{ flex: 'none' }} onClick={() => s.selectCut(c.id)}><img src={url} alt={c.name} style={{ width: wide ? 96 : 56, aspectRatio: wide ? '16 / 9' : '9 / 16' }} />[컷 {i + 1}]</button>)}</div>
        {/* 캐릭터는 부위(몸·복장·얼굴…)와 인물마다 같은 이름의 레이어가 있어, 이름별 한 줄로 묶어 함께 켜고 끕니다. */}
        {KINDS.map(([kind, label]) => {
          const mine = leaves.filter((n) => kindOf(n.id) === kind);
          const names = kind === 'character' ? [...new Set([...['선화', '밑색', '명암'].filter((x) => mine.some((n) => n.name === x)), ...mine.map((n) => n.name)])] : [];
          const groups = kind === 'character' ? names.map((name) => ({ key: name, name, items: mine.filter((n) => n.name === name) })) : mine.map((n) => ({ key: n.id, name: n.name, items: [n] }));
          return <details key={kind} open={kind === 'character'}><summary>{label}</summary>{groups.map((g) => {
            const on = g.items.every((n) => n.visible), ids = new Set(g.items.map((n) => n.id));
            return <label key={g.key} className="flex gap-1 pl-3"><input type="checkbox" checked={on} ref={(el) => { if (el) el.indeterminate = !on && g.items.some((n) => n.visible); }} onChange={() => s.updateCut('레이어 표시', cut!.id, (c) => ({ ...c, nodes: c.nodes.map((x) => (ids.has(x.id) ? { ...x, visible: !on } : x)) }))} />{g.name}</label>;
          })}</details>;
        })}
      </div>
      <div className={pane + ' flex flex-col'}>
        <div className={row}>{[12, 24].map((f) => <button key={f} className={chip(fps === f)} onClick={() => setFps(f)}>{f}fps</button>)}
          <button className="tp-chip" disabled={busy || !cut} onClick={() => void play(false, fps)}>▶ 재생</button><button className="tp-chip" onClick={() => still(0)}>■ 정지</button>
          <button className="tp-chip" disabled={busy || !cut} onClick={() => void play(true, 12)}>⚡ 초안 고속 렌더</button><button className="tp-chip on" disabled={busy || !cut} onClick={() => void play(true, 24)}>최종 고화질 MP4 내보내기</button>
          <select aria-label="화면 규격" value={wide ? 'w' : 's'} onChange={(e) => setWide(e.target.value === 'w')}><option value="s">쇼츠 9:16</option><option value="w">가로 16:9</option></select>
          <button className="tp-chip" onClick={() => setWide(!wide)}>↔ 가로/세로 전환</button>
          <button className="tp-chip" onClick={() => cut && setArrows({ ...arrows, [cut.id]: mineArrows.slice(0, -1) })}>↶ 화살표 취소</button></div>
        <div className="relative min-h-64 flex-1">
          <canvas ref={view} width={w} height={h} className="absolute inset-0 h-full w-full object-contain" style={{ background: 'transparent' }} />
          <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full cursor-crosshair" style={{ touchAction: 'none' }}
            onDoubleClick={() => { setFace(faceBefore.current); setSetup(true); }}
            onPointerDown={(e) => { if (e.timeStamp - lastDown.current > 500) faceBefore.current = face; lastDown.current = e.timeStamp; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ ...at(e), dx: 0, dy: 0 }); }}
            onPointerMove={(e) => { if (drag) { const p = at(e); setDrag({ ...drag, dx: p.x - drag.x, dy: p.y - drag.y }); } }} onPointerUp={release}>
            <defs><marker id="tp-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#e11" /></marker></defs>
            {!busy && <g transform={`translate(${w / 2} ${h / 2}) scale(${k}) translate(${-W / 2} ${-H / 2})`}>{[...mineArrows, ...(drag ? [drag] : [])].map((a, i) => <line key={i} x1={a.x} y1={a.y} x2={a.x + a.dx} y2={a.y + a.dy} stroke="#e11" strokeWidth={8 / k} markerEnd="url(#tp-head)" />)}</g>}
          </svg>
        </div>
        <small>드래그: 움직일 방향 화살표 · 클릭: 왼눈 → 오른눈 → 입 위치 지정 · 더블클릭: 규격 설정</small>
        {result && <video src={result} controls loop className="max-h-40" />}
      </div>
      <div className={pane}><b>스마트 연출 콘솔</b>
        <div>1. 장면 의도 (연출 프리셋)</div><div className={row}>{MOODS.map(([m, p, c]) => <button key={m} className={chip(mood === m)} onClick={() => { setMood(m); setPower(p); setCamera(c); }}>{m}</button>)}</div>
        <label>모션 강도 {power.toFixed(1)}<input type="range" min="0.2" max="2" step="0.1" value={power} onChange={(e) => setPower(+e.target.value)} /></label>
        <div>2. 동작 & 실사 모션 추출</div><div className={row}>{MOTIONS.map((m) => <button key={m} className={chip(motion.includes(m))} onClick={() => setMotion(motion.includes(m) ? motion.filter((x) => x !== m) : [...motion, m])}>{m}</button>)}</div>
        <label className="block rounded border border-dashed p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setVideo(e.dataTransfer.files[0]); }}>실사 동작 영상 드래그 (OpenPose 추출) {video?.name}<input type="file" accept="video/mp4,video/webm" onChange={(e) => setVideo(e.target.files?.[0])} /></label>
        <button className="tp-chip" disabled={busy || !video || !cut} onClick={() => void transfer()}>캐릭터에 움직임 적용</button>
        {result && <a href={result} target="_blank" rel="noreferrer">AI 영상 열기·저장</a>}
        <div>3. 성우 대사 & 자동 립싱크</div><div className={row}><button role="switch" aria-checked={lip} className={chip(lip)} onClick={() => setLip(!lip)}>대사 음성 자동 립싱크 {lip ? 'ON' : 'OFF'}</button>
          <select aria-label="화자" value={speaker} onChange={(e) => setSpeaker(e.target.value)}><option value="">전체 화자</option>{[...new Set(clips.map((c) => c.who))].filter(Boolean).map((n) => <option key={n}>{n}</option>)}</select><VoiceCasting /></div>
        <div>4. 카메라 워킹</div><div className={row}>{CAMERAS.map((m) => <button key={m} className={chip(camera === m)} onClick={() => setCamera(m)}>{m}</button>)}</div>
      </div>
    </div>
    <div className="space-y-1 rounded-lg border bg-card p-2">
      <div className={row}><button className={chip(snap)} onClick={() => setSnap(!snap)}>자석 스냅 {snap ? 'ON' : 'OFF'}</button><code>{now.toFixed(2)} / {total.toFixed(2)}초</code><input aria-label="재생 위치" className="flex-1" type="range" min="0" max={total} step="0.05" value={now} onChange={(e) => seek(+e.target.value)} /></div>
      {track('1. 배경', [{ key: 'bg', label: leaves.filter((n) => bg.includes(n.id)).map((n) => n.name).join(', ') || '흰 배경', sec: total }])}
      {track('2. 캐릭터 애니', [{ key: 'a', label: `${motion.join(', ') || '정지'} · ${camera}`, sec: total }])}
      {track('3. 성우 대사 (자동 립싱크)', clips.filter((c) => c.cutId === cut?.id).map((c) => ({ key: c.id, label: `${c.who}: ${c.text}`, sec: c.sec + 0.2 })))}
      <div className={row}><b className="w-40">4. BGM · 효과음</b><input type="file" accept="audio/*" onChange={(e) => setBgm(e.target.files?.[0])} />{bgm?.name}</div>
    </div>
    <SpecDialog mode="애니메이션" open={setup} onClose={() => setSetup(false)} />
  </section>;
}
