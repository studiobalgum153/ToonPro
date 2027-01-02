// Step 3: 조명 프리셋, 크로마키, 컷 타임라인·영상 저장, 대사 읽기, 단축키 프리셋
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { useSaved } from './Shell';
import { VoiceCasting, VoiceTrack } from './Cast';
import { importedToNodes } from './files';
import { compositeCut, ctx2d } from './render';
import { H, W } from './types';

const LIGHT: [string, string, GlobalCompositeOperation, number][] = [['낮', '#fff4cf', 'screen', 0.25], ['노을', '#ff9a55', 'multiply', 0.5], ['밤', '#27367a', 'multiply', 0.65]];

export function ImageFx() {
  const s = useStudio();
  const light = ([name, color, blend, opacity]: (typeof LIGHT)[number]) => {
    const cut = s.cut; if (!cut) return;
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
    const added = importedToNodes(`${name} 조명`, [{ group: '조명', name: `${name} 조명`, canvas }]);
    for (const [id, c] of added.canvases) { s.layers.set(id, c); s.touch(cut.id, id); }
    s.updateCut('조명 추가', cut.id, (c) => ({ ...c, nodes: [...c.nodes, ...added.nodes.map((n) => (n.kind === 'layer' ? { ...n, blend, opacity } : n))] }));
  };
  const chroma = () => {
    const cut = s.cut, leaf = s.leaf, canvas = leaf && s.layers.get(leaf.id);
    if (!cut || !leaf || !canvas || leaf.locked) return void toast.error('잠기지 않은 그림 레이어를 선택하세요.');
    s.recordPixels('배경 색 제거', cut.id, leaf.id);
    const ctx = ctx2d(canvas), img = ctx.getImageData(0, 0, W, H), d = img.data;
    const key = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16));
    for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i]! - key[0]!, d[i + 1]! - key[1]!, d[i + 2]! - key[2]!) < 70) d[i + 3] = 0;
    ctx.putImageData(img, 0, 0); s.touch(cut.id, leaf.id);
  };
  return <><b>시간대 조명</b><div className="tp-row">{LIGHT.map((l) => <button key={l[0]} className="tp-chip" onClick={() => light(l)}>{l[0]}</button>)}</div>
    <button className="tp-chip" onClick={chroma}>현재 색과 비슷한 영역 제거 (크로마키)</button></>;
}

/** 현재 장면의 컷을 순서대로 재생하고 WebM으로 저장합니다. */
export function Timeline() {
  const s = useStudio();
  const [fps, setFps] = useState(12);
  const [busy, setBusy] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const cuts = s.scene?.cuts ?? [];
  const play = async (record: boolean) => {
    const c = view.current, ctx = c?.getContext('2d');
    if (!c || !ctx || !cuts.length) return;
    setBusy(true);
    try {
      const chunks: Blob[] = [];
      const rec = record ? new MediaRecorder(c.captureStream(fps), { mimeType: 'video/webm' }) : null;
      if (rec) { rec.ondataavailable = (e) => chunks.push(e.data); rec.start(); }
      for (const cut of cuts) {
        const frames = Math.round((cut.sec ?? 2) * fps);
        for (let f = 0; f < frames && alive.current; f++) { compositeCut(ctx, cut, s.layers); await new Promise((ok) => setTimeout(ok, 1000 / fps)); }
      }
      if (rec) {
        await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
        const url = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
        Object.assign(document.createElement('a'), { href: url, download: `${s.doc.title}.webm` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch { toast.error('이 환경에서는 영상을 재생·저장할 수 없습니다.'); }
    setBusy(false);
  };
  return <div className="tp-time"><canvas ref={view} width={W} height={H} />
    <select aria-label="프레임 속도" value={fps} disabled={busy} onChange={(e) => setFps(+e.target.value)}><option value={12}>12fps</option><option value={24}>24fps</option></select>
    <button className="tp-chip" disabled={busy} onClick={() => void play(false)}>▶ 재생</button>
    <button className="tp-chip" disabled={busy} onClick={() => void play(true)}>WebM 저장</button>
    {cuts.map((c) => <label key={c.id} className={'tp-chip ' + (s.cut?.id === c.id ? 'on' : '')}><button onClick={() => s.selectCut(c.id)}>{c.name}</button>
      <input type="number" min="0.5" max="30" step="0.5" value={c.sec ?? 2} onChange={(e) => s.updateCut('컷 길이', c.id, (x) => ({ ...x, sec: Math.min(30, Math.max(0.5, +e.target.value || 2)) }))} />초</label>)}
  </div>;
}

/** 운영체제에 설치된 음성으로 현재 컷 대사를 읽습니다. 화자별 높낮이를 저장합니다. */
export function VoiceBar() {
  const s = useStudio();
  const [pitch, setPitch] = useSaved<Record<string, number>>('tp.pitch', {});
  const say = (who: string, text: string) => {
    if (!('speechSynthesis' in window)) return void toast.error('음성 읽기를 지원하지 않는 환경입니다.');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.pitch = pitch[who] ?? 1;
    speechSynthesis.speak(u);
  };
  return <div className="tp-time"><VoiceCasting /><VoiceTrack />{s.cut?.bubbles.length ? s.cut.bubbles.map((b) => <span key={b.id} className="tp-chip">
    <button onClick={() => say(b.who, b.text)}>🔊 {b.who || '화자'}: {b.text.slice(0, 20)}</button>
    <input type="range" aria-label="목소리 높이" min="0.5" max="1.8" step="0.1" value={pitch[b.who] ?? 1} onChange={(e) => setPitch({ ...pitch, [b.who]: +e.target.value })} /></span>) : <small>이 컷에는 대사가 없습니다.</small>}</div>;
}

const COMMON = { 'Ctrl+KeyZ': 'undo', 'Ctrl+Shift+KeyZ': 'redo', 'Ctrl+KeyS': 'save', BracketLeft: 'smaller', BracketRight: 'bigger', 'Ctrl+Equal': 'zoomIn', 'Ctrl+Minus': 'zoomOut', 'Ctrl+Digit0': 'resetView', 'Ctrl+KeyK': 'settings' };
const PRESETS: Record<string, Record<string, string> | null> = {
  'ToonPro 통합': null,
  '드로잉형': { ...COMMON, KeyP: 'pencil', KeyB: 'brush', KeyE: 'eraser', KeyG: 'fill', KeyI: 'picker', KeyT: 'text', KeyM: 'lasso', KeyH: 'hand', 'Ctrl+KeyY': 'redo' },
  '리터치형': { ...COMMON, KeyB: 'brush', KeyN: 'pencil', KeyE: 'eraser', KeyG: 'fill', KeyI: 'picker', KeyT: 'text', KeyL: 'lasso', KeyH: 'hand', KeyC: 'cut' },
  '컷 편집형': { ...COMMON, KeyC: 'cut', KeyV: 'bubble', KeyT: 'text', KeyH: 'hand', Equal: 'zoomIn', Minus: 'zoomOut' },
};
export function KeyPreset() {
  const [name, setName] = useSaved('tp.keypreset', 'ToonPro 통합');
  // 예전에 저장한 이름은 새 이름으로 바꿉니다.
  useEffect(() => { if (!(name in PRESETS)) setName(({ 클립스튜디오: '드로잉형', 포토샵: '리터치형', 프리미어: '컷 편집형' } as Record<string, string>)[name] ?? 'ToonPro 통합'); }, [name, setName]);
  return <select aria-label="단축키 프리셋" title="단축키 프리셋" value={name} onChange={(e) => {
    const map = PRESETS[e.target.value];
    if (map) localStorage.setItem('keys-v3', JSON.stringify(map)); else localStorage.removeItem('keys-v3');
    setName(e.target.value); toast.success(`${e.target.value} 단축키를 적용했습니다.`);
  }} style={{ width: 'auto' }}>{Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}</select>;
}
