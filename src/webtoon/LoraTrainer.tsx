// 탭 2: 작가 화풍 정밀 학습 화면과 진행 상황 감시
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { rpc } from './bridge';
import { loadMeta, saveMeta } from './storage';

export type Lora = { file: string; trigger: string; base: string; focus?: string };
type Pending = { id: string; name: string; images: string[]; growId?: string };
type Job = { phase: string; id?: string; step?: number; pct?: number; eta?: string; message?: string; lora?: Lora };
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

const KINDS = [['webtoon', '한국 풀컬러 웹툰체'], ['manga', '일본 흑백 출판만화(스크린톤/펜선)체'], ['action', '선 굵은 액션/극화체'], ['sd', '귀여운 SD/일상 개그체'], ['water', '수채화/일러스트풍']] as const;
const dataUrl = (f: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
/** 대표 썸네일용 작은 사본 (세로로 긴 원고는 윗부분 정사각형) */
async function preview(f: File) {
  const img = await createImageBitmap(f), side = Math.min(img.width, img.height);
  const c = Object.assign(document.createElement('canvas'), { width: 768, height: 768 });
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, 0, side, side, 0, 0, 768, 768);
  img.close();
  return c.toDataURL('image/jpeg', 0.9);
}
/** 그림 엔진은 한국어를 읽지 못하므로 집중 포인트를 영어 태그로 바꿉니다. */
async function toTags(text: string) {
  if (!text || !/[^\x00-\x7f]/.test(text)) return text;
  const api = 'http://127.0.0.1:11434/api';
  const { models } = await (await fetch(`${api}/tags`)).json();
  if (!models[0]) throw new Error('Ollama 모델이 없습니다. 집중 포인트를 영어로 적어 주세요.');
  const res = await fetch(`${api}/generate`, { method: 'POST', body: JSON.stringify({ model: models[0].name, stream: false, keep_alive: 0, prompt: `Translate these art style points into short English image tags, comma separated, tags only: ${text}` }) });
  if (!res.ok) throw new Error(`집중 포인트 번역 실패 (Ollama ${res.status})`);
  return String((await res.json()).response).replace(/[\n()"']/g, ' ').trim();
}

export function LoraTrainer({ trained }: { trained: { id: string; name: string; lora: Lora }[] }) {
  const j = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => job, () => job);
  const [name, setName] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState('webtoon');
  const [focus, setFocus] = useState('');
  const [steps, setSteps] = useState('1500');
  const [growId, setGrowId] = useState('');
  const [rep, setRep] = useState(0);
  const [msg, setMsg] = useState('');
  const [starting, setStarting] = useState(false);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  useEffect(() => setMsg(''), [j.phase]);
  const running = j.phase === 'running', grow = steps === 'grow';
  const start = async () => {
    const old = grow ? trained.find((t) => t.id === growId) : undefined;
    if (grow && !old) return setMsg('추가 학습할 화풍을 골라 주세요.');
    if (!old && !name.trim()) return setMsg('화풍 이름을 입력해 주세요.');
    if (files.length < 5) return setMsg('원고 5장 이상이 필요합니다.');
    setStarting(true);
    try {
      const tags = await toTags(focus.trim());
      const id: string = await rpc('loraBegin');
      for (const [i, f] of files.entries()) { setMsg(`원고 보내는 중 ${i + 1}/${files.length}`); await rpc('loraUpload', id, i, await dataUrl(f)); }
      const images = await Promise.all([files[rep]!, ...files.filter((_, i) => i !== rep).slice(0, 3)].map(preview));
      await rpc('loraStart', { id, kind, focus: tags, steps: grow ? 1000 : +steps, grow: old?.lora });
      await saveMeta('loraPending', { id, name: old?.name ?? name.trim(), images, growId: old?.id });
      set({ phase: 'running', id, step: 1, pct: 0, message: '준비 중' });
      setMsg('');
    } catch (e) { setMsg(`시작 실패: ${(e as Error).message} (최신 ToonPro Bridge가 켜져 있어야 합니다)`); }
    finally { setStarting(false); }
  };
  return <div>
    <p>① 화풍 모델 이름</p><input style={{ width: '100%' }} value={name} disabled={grow} onChange={(e) => setName(e.target.value)} />
    <p>② 작품 화풍 유형</p>
    <select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    <p>③ 집중 학습 포인트 (선택)</p>
    <textarea rows={2} style={{ width: '100%' }} value={focus} placeholder="거친 먹선과 짙은 그림자 강조" onChange={(e) => setFocus(e.target.value)} />
    <p>④ 원고 폴더 (폴더째 선택, 컷 분할 후 최대 150컷 자동 선별, 현재 {files.length}장)</p>
    <input type="file" multiple disabled={running} ref={(el) => el?.setAttribute('webkitdirectory', '')} onChange={(e) => { setFiles(Array.from(e.target.files ?? []).filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type)).slice(0, 600)); setRep(0); const folder = e.target.files?.[0]?.webkitRelativePath.split('/')[0]; if (folder && !name.trim()) setName(folder); }} />
    {!!urls.length && <p>⑤ 대표 썸네일: 그림을 눌러 지정</p>}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxHeight: 180, overflow: 'auto' }}>{urls.map((u, i) => <img key={u} src={u} alt={`원고 ${i + 1}`} onClick={() => setRep(i)} style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', border: `3px solid ${i === rep ? '#3b82f6' : 'transparent'}` }} />)}</div>
    <p>⑥ 학습 강도</p>
    <select value={steps} onChange={(e) => setSteps(e.target.value)}><option value="1000">가볍게 (1000 스텝, 빠른 테스트)</option><option value="1500">표준 (1500 스텝, 권장)</option><option value="2500">정밀 (2500 스텝, 고밀도 재현)</option><option value="grow">기존 화풍에 추가 원고 누적 학습 (성장 모드)</option></select>
    {grow && <select value={growId} onChange={(e) => setGrowId(e.target.value)}><option value="">화풍 선택</option>{trained.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
    <p role="status">{msg || (j.phase === 'done' ? '학습 완료! 4-2에 등록했습니다.' : j.message)}</p>
    {running ? <>
      <ol style={{ paddingLeft: 18 }}>{['원고 자동 분할·리사이징', 'AI 화풍 특징 태깅', 'GPU 신경망 학습'].map((t, i) => <li key={t} style={{ fontWeight: j.step === i + 1 ? 700 : 400, opacity: j.step === i + 1 ? 1 : 0.6 }}>{t}</li>)}</ol>
      <progress max={100} value={j.pct ?? 0} style={{ width: '100%' }} /><p>{j.pct ?? 0}%{j.eta ? `, 남은 시간 약 ${j.eta}` : ''}</p>
      <button className="tp-chip" onClick={() => void rpc('loraStop').catch(() => setMsg('중단 요청을 보내지 못했습니다.'))}>학습 중단</button>
    </> : <button className="tp-chip on" disabled={starting} onClick={() => void start()}>AI 화풍 학습 시작</button>}
  </div>;
}
