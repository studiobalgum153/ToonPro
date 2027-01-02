// 참고 영상의 관절·깊이를 추출해 만화 캐릭터 애니메이션(MP4)으로 변환
import { useEffect, useRef, useState } from 'react';
import { rpc } from './bridge';
import { FloatWindow } from './FloatWindow';
import { activeArtStyle } from './StylePresets';
import { useClips, VoiceCasting, VoiceTrack } from './Cast';
import { compositeCut } from './render';
import { useStudio } from './store';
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

async function generate(video: File, character: File, text: string, frames: number, fps = 8) {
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
  const src = add('VHS_LoadVideo', { video: await upload(video), force_rate: fps, force_size: 'Disabled', custom_width: 512, custom_height: 768, frame_load_cap: frames, skip_first_frames: 0, select_every_nth: 1 });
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

const MOTIONS = ['머리카락·옷깃 흩날림', '숨쉬기·눈 깜빡임', '달리기', '걷기', '놀람', '타격 이펙트'];
const CAMERAS = ['고정', '천천히 줌인', '좌우 패닝', '충격 흔들림'];
type Pt = { x: number; y: number };

export function MotionTransfer() {
  const s = useStudio();
  const clips = useClips();
  const view = useRef<HTMLCanvasElement>(null);
  const token = useRef(0);
  const [motion, setMotion] = useState<string[]>(['숨쉬기·눈 깜빡임']);
  const [camera, setCamera] = useState('천천히 줌인');
  const [lip, setLip] = useState(true);
  const [final, setFinal] = useState(false);
  const [wide, setWide] = useState(false);
  const [split, setSplit] = useState<string[]>();
  const [face, setFace] = useState<Pt[]>([]);
  const [bgm, setBgm] = useState<File>();
  const [video, setVideo] = useState<File>();
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const cut = s.cut;
  const leaves = cut?.nodes.filter((n) => n.kind === 'layer') ?? [];
  const bg = split ?? leaves.filter((n) => /배경|조명|background|bg/i.test(n.name)).map((n) => n.id);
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
        if (has('숨쉬기·눈 깜빡임')) ctx.scale(1, 1 + Math.sin(t * 2.5) * 0.006);
        if (has('걷기')) ctx.translate(0, -Math.abs(Math.sin(t * 5)) * 10);
        if (has('달리기')) { ctx.translate(Math.sin(t * 9) * 6, -Math.abs(Math.sin(t * 9)) * 24); ctx.rotate(0.03); }
        if (has('놀람') && t < 0.5) ctx.translate(0, -Math.sin((t / 0.5) * Math.PI) * 40);
      }
      ctx.translate(-W / 2, -H / 2);
      if (isChar && has('머리카락·옷깃 흩날림')) for (let y = 0; y < H; y += 6) ctx.drawImage(img, 0, y, W, 6, Math.sin(t * 5 + y / 60) * 4, y, W, 6);
      else ctx.drawImage(img, 0, 0);
      // 찍어 둔 위치(눈, 눈, 입)에 눈 깜빡임과 입 모양을 덧그립니다.
      if (isChar && lip) {
        ctx.fillStyle = '#3a1c1c';
        const mouth = face[2];
        if (mouth && level > 0.02) { ctx.beginPath(); ctx.ellipse(mouth.x, mouth.y, W * 0.018, W * 0.004 + Math.min(1, level * 5) * W * 0.016, 0, 0, 7); ctx.fill(); }
        if (t % 3 > 2.85) for (const e of face.slice(0, 2)) { ctx.fillRect(e.x - W * 0.02, e.y - 3, W * 0.04, 6); }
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

  const play = async (record: boolean) => {
    const c = view.current;
    if (!c || !cut) return;
    const mine = clips.filter((x) => x.cutId === cut.id), run = ++token.current, fps = final ? 24 : 8;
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
      const starts = [];
      for (const x of mine) { starts.push(await source(x.blob, 1, meter, at)); at += x.sec + 0.2; }
      if (bgm) { const mix = ac.createGain(); mix.connect(out); mix.connect(ac.destination); starts.push(await source(bgm, 0.25, mix, 0)); }
      const parts = layers(), ctx = c.getContext('2d')!, chunks: Blob[] = [];
      const rec = record ? new MediaRecorder(new MediaStream([...c.captureStream(fps).getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: type }) : null;
      if (rec) { rec.ondataavailable = (e) => chunks.push(e.data); rec.start(); }
      await ac.resume(); starts.forEach((f) => f());
      const begin = performance.now();
      for (let t = 0; t < total && run === token.current; t = (performance.now() - begin) / 1000) {
        meter.getFloatTimeDomainData(wave);
        draw(ctx, parts, t, total, Math.hypot(...wave) / Math.sqrt(wave.length));
        await new Promise((ok) => setTimeout(ok, 1000 / fps));
      }
      if (rec) {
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
      setResult(await generate(video!, new File([blob], 'character.png', { type: 'image/png' }), motion.join(', '), 16, final ? 24 : 8)); setMsg('완료했습니다.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const install = () => { setMsg('애니메이션 엔진 설치 중입니다. 수 GB를 받으므로 창을 닫지 마세요.'); rpc('engineInstall', ['motion']).then(() => setMsg('설치 완료. 그림 엔진을 다시 시작해 주세요.'), (e: Error) => setMsg(e.message)); };
  const chip = (on: boolean) => 'tp-chip ' + (on ? 'on' : '');
  const row = 'flex flex-wrap items-center gap-1';
  const [w, h] = wide ? [1920, 1080] : [1080, 1920];

  return <section className="space-y-2 rounded-lg border bg-card p-2 text-xs">
    <div className={row}><b>🎞️ 애니메이션 콘솔</b><button className="tp-chip" onClick={install}>엔진 원클릭 설치</button><VoiceCasting /></div>
    <div className={row}>컷 가져오기{s.scene?.cuts.map((c) => <button key={c.id} className={chip(c.id === cut?.id)} onClick={() => s.selectCut(c.id)}>{c.name}</button>)}</div>
    <div className={row}>배경 레이어로 지정{leaves.map((n) => <button key={n.id} className={chip(bg.includes(n.id))} onClick={() => setSplit(bg.includes(n.id) ? bg.filter((x) => x !== n.id) : [...bg, n.id])}>{n.name}</button>)}</div>
    <canvas ref={view} width={w} height={h} style={{ maxWidth: '100%', maxHeight: 360, margin: 'auto', background: '#fff' }} onClick={(e) => {
      // 화면 좌표를 컷 좌표로 바꿉니다(정지 화면 기준).
      const r = e.currentTarget.getBoundingClientRect(), k = Math.max(w / W, h / H);
      const p = { x: ((e.clientX - r.left) / r.width * w - w / 2) / k + W / 2, y: ((e.clientY - r.top) / r.height * h - h / 2) / k + H / 2 };
      const next = face.length >= 3 ? [p] : [...face, p];
      setFace(next); setMsg(next.length < 3 ? `다음 위치를 클릭하세요: ${['왼쪽 눈', '오른쪽 눈', '입'][next.length]}` : '얼굴 위치를 지정했습니다.');
    }} />
    <div className={row}><button className={chip(lip)} aria-pressed={lip} onClick={() => setLip(!lip)}>대사 음성 자동 립싱크 {lip ? 'ON' : 'OFF'}</button><small>▶를 한 번 누른 뒤 화면에서 왼눈 → 오른눈 → 입 순서로 클릭</small></div>
    <div className={row}>모션{MOTIONS.map((m) => <button key={m} className={chip(motion.includes(m))} onClick={() => setMotion(motion.includes(m) ? motion.filter((x) => x !== m) : [...motion, m])}>{m}</button>)}</div>
    <div className={row}>카메라{CAMERAS.map((m) => <button key={m} className={chip(camera === m)} onClick={() => setCamera(m)}>{m}</button>)}</div>
    <div className={row}><button className={chip(!final)} onClick={() => setFinal(false)}>고속 초안(8fps)</button><button className={chip(final)} onClick={() => setFinal(true)}>최종 고화질(24fps)</button>
      <select aria-label="화면 규격" value={wide ? 'w' : 's'} onChange={(e) => setWide(e.target.value === 'w')}><option value="s">쇼츠 1080×1920</option><option value="w">유튜브 1920×1080</option></select></div>
    <label className="block rounded border border-dashed p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setVideo(e.dataTransfer.files[0]); }}>실사 참고 동영상 끌어놓기(OpenPose) {video?.name}<input type="file" accept="video/mp4,video/webm" onChange={(e) => setVideo(e.target.files?.[0])} /></label>
    <button className="tp-chip" disabled={busy || !video || !cut} onClick={() => void transfer()}>캐릭터에 움직임 적용</button>
    {result && <><video src={result} controls loop style={{ width: '100%' }} /><a href={result} target="_blank" rel="noreferrer">AI 영상 열기·저장</a></>}
    <div className="space-y-1 rounded border p-1">
      <div><b>배경</b> {leaves.filter((n) => bg.includes(n.id)).map((n) => n.name).join(', ') || '흰 배경'}</div>
      <div><b>캐릭터 애니</b> {motion.join(', ') || '정지'} · {camera}</div>
      <VoiceTrack />
      <label className="block"><b>BGM·효과음</b> <input type="file" accept="audio/*" onChange={(e) => setBgm(e.target.files?.[0])} /></label>
    </div>
    <div className={row}><button className="tp-chip" disabled={busy || !cut} onClick={() => void play(false)}>▶ 미리보기</button><button className="tp-chip on" disabled={busy || !cut} onClick={() => void play(true)}>MP4 원클릭 내보내기</button></div>
    <p role="status">{msg}</p>
  </section>;
}
