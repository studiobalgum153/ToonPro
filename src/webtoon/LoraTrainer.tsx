// 탭 2: 작가 화풍 정밀 학습 화면과 진행 상황 감시
import { useEffect, useState, useSyncExternalStore } from 'react';
import { rpc } from './bridge';
import { loadMeta, saveMeta } from './storage';

export type Lora = { file: string; trigger: string; base: string };
type Pending = { id: string; name: string; images: string[] };
type Job = { phase: string; id?: string; pct?: number; eta?: string; message?: string; lora?: Lora };
let job: Job = { phase: 'idle' }, timer = 0, busy = false;
const subs = new Set<() => void>();
const set = (j: Job) => { job = j; subs.forEach((f) => f()); };

/** 창을 닫거나 새로고침해도 완료되면 4-2에 등록합니다. */
export function watchLora(register: (p: Pending, lora: Lora) => Promise<unknown>) {
  if (timer) return;
  timer = window.setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const p = await loadMeta<Pending | null>('loraPending');
      if (!p) return;
      const j: Job = await rpc('loraStatus');
      if (j.id !== p.id) { set({ phase: 'error', message: '학습 기록이 없습니다 (Bridge가 다시 시작됨).' }); await saveMeta('loraPending', null); return; }
      if (j.phase === 'done') { await register(p, j.lora!); await saveMeta('loraPending', null); }
      if (j.phase === 'error') await saveMeta('loraPending', null);
      set(j);
    } catch { /* Bridge 연결 대기 */ } finally { busy = false; }
  }, 2000);
}

async function resize(f: File) {
  const img = await createImageBitmap(f), k = Math.min(1, 1536 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.95);
}

export function LoraTrainer() {
  const j = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => job, () => job);
  const [name, setName] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [steps, setSteps] = useState(1500);
  const [msg, setMsg] = useState('');
  const [starting, setStarting] = useState(false);
  useEffect(() => setMsg(''), [j.phase]);
  const running = j.phase === 'running';
  const choose = async (files: FileList | null) => {
    setMsg('이미지를 읽는 중…');
    try { setImages(await Promise.all(Array.from(files ?? []).filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type)).slice(0, 60).map(resize))); setMsg(''); }
    catch { setMsg('읽을 수 없는 이미지가 있습니다.'); }
  };
  const start = async () => {
    if (!name.trim() || images.length < 5) return setMsg('모델 이름과 원고 5장 이상이 필요합니다.');
    setStarting(true);
    try {
      const id: string = await rpc('loraStart', { images, steps });
      await saveMeta('loraPending', { id, name: name.trim(), images: images.slice(0, 5) });
      set({ phase: 'running', id, pct: 0, message: '준비 중' });
    } catch (e) { setMsg(`시작 실패: ${(e as Error).message} (최신 ToonPro Bridge가 켜져 있어야 합니다)`); }
    finally { setStarting(false); }
  };
  return <div>
    <p>① 화풍 모델 이름</p><input style={{ width: '100%' }} value={name} onChange={(e) => setName(e.target.value)} />
    <p>② 원고 폴더 (권장 15~30장, 현재 {images.length}장)</p>
    <input type="file" multiple disabled={running} ref={(el) => el?.setAttribute('webkitdirectory', '')} onChange={(e) => void choose(e.target.files)} />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{images.map((u, i) => <img key={i} src={u} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 4 }} />)}</div>
    <p>③ 학습 강도</p>
    <select value={steps} onChange={(e) => setSteps(+e.target.value)}><option value={1000}>가볍게 1000스텝</option><option value={1500}>표준 1500스텝</option><option value={2500}>정밀 2500스텝</option></select>
    <p role="status">{msg || (j.phase === 'done' ? '학습 완료! 4-2에 등록했습니다.' : j.message)}</p>
    {running ? <>
      <progress max={100} value={j.pct ?? 0} style={{ width: '100%' }} /><p>{j.pct ?? 0}% {j.eta ? `· 남은 시간 약 ${j.eta}` : ''}</p>
      <button className="tp-chip" onClick={() => void rpc('loraStop').catch(() => setMsg('중단 요청을 보내지 못했습니다.'))}>학습 중단</button>
    </> : <button className="tp-chip on" disabled={starting} onClick={() => void start()}>④ AI 화풍 학습 시작</button>}
  </div>;
}
