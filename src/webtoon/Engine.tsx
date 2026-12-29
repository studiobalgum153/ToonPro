// PC 프로그램 전용: 엔진 상태등, 초기 세팅, 작품 소스 창.
import { useEffect, useState } from 'react';

export type Status = 'connected' | 'preparing' | 'missing';
export type Kind = 'style' | 'characters' | 'outfits' | 'backgrounds';
export interface Meta { kind: Kind; name: string; note: string; stage?: string; owner?: string; from?: number; to?: number }
export interface Item extends Meta { id: string; thumbs: string[] }
declare global {
  interface Window {
    tp?: {
      status(): Promise<Status>; openEngine(): Promise<string>; connect(): Promise<string>;
      items(work: string): Promise<Item[]>; addItem(work: string, meta: Meta): Promise<Item[]>; removeItem(work: string, id: string): Promise<Item[]>;
    };
  }
}


const KINDS: [Kind, string][] = [['style', '스타일'], ['characters', '캐릭터'], ['outfits', '의상·아이템'], ['backgrounds', '배경']];
const STAGES = ['전체', '콘티', '데생', '펜터치', '채색', '완성'];

function Source({ work }: { work: string }) {
  const [kind, setKind] = useState<Kind>('style');
  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState({ name: '', note: '', stage: '전체', owner: '', from: 1, to: 5 });
  const [error, setError] = useState('');
  const run = (job: Promise<Item[]>) => job.then((list) => { setItems(list); setError(''); }, (e) => setError(e.message));
  useEffect(() => { run(window.tp!.items(work)); }, [work]);
  const add = () => {
    const meta: Meta = { kind, name: form.name, note: form.note, ...(kind === 'style' && { stage: form.stage }), ...(kind === 'outfits' && { owner: form.owner }), ...(kind === 'backgrounds' && { from: form.from, to: Math.max(form.from, form.to) }) };
    run(window.tp!.addItem(work, meta));
  };
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  return <section className="space-y-2 [&_button]:rounded-md [&_button]:border [&_button]:px-2 [&_button]:py-1 [&_input]:rounded-md [&_input]:border [&_select]:rounded-md [&_select]:border [&_textarea]:w-full [&_textarea]:rounded-md [&_textarea]:border">
    <nav>{KINDS.map(([k, label]) => <button key={k} className={k === kind ? 'font-bold border-primary' : ''} onClick={() => setKind(k)}>{label}</button>)}</nav>
    <input placeholder="이름" value={form.name} onChange={(e) => set({ name: e.target.value })} />
    <textarea placeholder={kind === 'characters' ? '특징 (머리, 눈, 체형, 말투)' : '설명'} value={form.note} onChange={(e) => set({ note: e.target.value })} />
    {kind === 'style' && <label>적용 단계 <select value={form.stage} onChange={(e) => set({ stage: e.target.value })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>}
    {kind === 'outfits' && <select aria-label="캐릭터" value={form.owner} onChange={(e) => set({ owner: e.target.value })}><option value="">공용</option>{items.filter((i) => i.kind === 'characters').map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>}
    {kind === 'backgrounds' && <label>적용 컷 <input type="number" min={1} value={form.from} onChange={(e) => set({ from: +e.target.value })} /> ~ <input type="number" min={1} value={form.to} onChange={(e) => set({ to: +e.target.value })} /></label>}
    <button disabled={!form.name.trim()} onClick={add}>이미지 골라 등록</button>
    {error && <p role="alert">{error}</p>}
    <ul>{items.filter((i) => i.kind === kind).map((i) => <li key={i.id}>
      <b>{i.name}</b> {i.stage} {i.from && `${i.from}~${i.to}컷`}
      <div>{i.thumbs.map((t, n) => <img key={n} src={t} alt={i.name} width={80} />)}</div>
      <small>{i.note}</small> <button onClick={() => run(window.tp!.removeItem(work, i.id))}>삭제</button>
    </li>)}</ul>
  </section>;
}

const LIGHT: Record<Status, string> = { connected: '🟢 로컬 엔진 연결됨', preparing: '🟡 엔진 준비 중', missing: '🔴 엔진 미설치' };

export function EngineBar({ work }: { work: string }) {
  const [desktop, setDesktop] = useState(false);
  const [status, setStatus] = useState<Status>('preparing');
  const [panel, setPanel] = useState<'' | 'setup' | 'source'>('');
  const [error, setError] = useState('');
  const check = () => window.tp?.status().then((s) => { setStatus(s); return s; });
  useEffect(() => {
    if (!window.tp) return;
    setDesktop(true);
    check()?.then((s) => { if (s === 'missing') setPanel('setup'); });
    const t = setInterval(check, 3000);
    return () => clearInterval(t);
  }, []);
  if (!desktop) return <span className="text-xs opacity-60">⚪ 엔진은 PC 프로그램에서 작동</span>;
  const btn = 'rounded-md border px-2 py-1 text-xs';
  return <>
    <button className={btn} title="엔진 폴더 열기" onClick={() => window.tp!.openEngine()}>{LIGHT[status]}</button>
    {status === 'missing' && <button className={btn} onClick={() => setPanel('setup')}>엔진 설정</button>}
    <button className={btn} onClick={() => setPanel('source')}>작품 소스</button>
    {panel && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="max-h-[85vh] w-[520px] space-y-3 overflow-auto rounded-lg border bg-card p-4 text-sm">
        <div className="flex justify-between"><b>{panel === 'setup' ? '엔진 초기 세팅' : `작품 소스 · ${work}`}</b><button onClick={() => setPanel('')}>✕ 닫기</button></div>
        {panel === 'setup' ? <>
          <p>내 PC의 ComfyUI_windows_portable 폴더를 골라 주세요. 지금 상태: {LIGHT[status]}</p>
          <button className={btn + ' w-full'} onClick={() => { setError(''); window.tp!.connect().then(check, (e) => setError(e.message)); }}>① 내 PC의 ComfyUI 폴더 연결/복사하기</button>
          <button className={btn + ' w-full'} onClick={check}>② 엔진 상태 다시 확인</button>
          {error && <p role="alert">{error}</p>}
        </> : <Source work={work} />}
      </div>
    </div>}
  </>;
}
