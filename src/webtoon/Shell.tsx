// Step 1: ToonPro 스튜디오 셸 (설계도 A, 1, 5, 7-2, 8, 4-1, 4-2 구역)
import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react';
import { useStudio, PENS } from './store';
import { webTp } from './comfy';
import type { Status } from './Engine';
import './shell.css';

export function useSaved<T>(key: string, base: T) {
  const [v, set] = useState<T>(() => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? base; } catch { return base; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } }, [key, v]);
  return [v, set] as const;
}

export const MODES: Record<string, string[]> = {
  웹툰: ['이야기', '콘티', '데생', '펜선', '컬러', '대사'],
  만화: ['이야기', '콘티', '데생', '펜선', '톤', '대사'],
  일러스트: ['기획', '썸네일', '데생', '선화', '채색', '마감'],
  광고: ['기획', '콘티', '시안', '선화', '컬러', '카피'],
  유튜브: ['대본', '콘티', '러프', '선화', '컬러', '자막'],
  동영상: ['대본', '콘티', '러프', '작화', '색보정', '자막'],
  애니메이션: ['스토리', '콘티', '원화', '동화', '컬러', '소리'],
  사운드: ['기획', '큐시트', '녹음', '편집', '믹스', '자막'],
};

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="tp-veil" onClick={onClose}><div role="dialog" aria-label={title} className="tp-glass tp-modal" onClick={(e) => e.stopPropagation()}>
    <header><b>{title}</b><button aria-label="닫기" onClick={onClose}>✕</button></header>{children}</div></div>;
}

interface Extra { id: string; name: string; url: string }
export function EngineLed({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [main, setMain] = useState<Status>('preparing');
  const [list, setList] = useSaved<Extra[]>('tp.engines', []);
  const [up, setUp] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState({ name: '', url: '' });
  useEffect(() => {
    let live = true;
    const check = async () => {
      const m = await (window.tp ?? webTp).status().catch(() => 'missing' as const);
      const res = await Promise.all(list.map(async (e) => [e.id, await fetch(e.url, { mode: 'no-cors', signal: AbortSignal.timeout(4000) }).then(() => true, () => false)] as const));
      if (live) { setMain(m); setUp(Object.fromEntries(res)); }
    };
    void check();
    const t = setInterval(check, 10000);
    return () => { live = false; clearInterval(t); };
  }, [list]);
  const total = main === 'missing' ? 'red' : main === 'preparing' || list.some((e) => !up[e.id]) ? 'yellow' : 'green';
  const text = { green: '모두 정상 연동', yellow: '준비 중', red: '연결 안 됨' }[total];
  return <>
    <button className="tp-led" onClick={() => setOpen(true)}><i className={total} />{text}</button>
    {/* 엔진 버튼은 자동 생성 이벤트를 받으므로 항상 마운트합니다 */}
    <div hidden={!open}><Modal title="엔진 세팅" onClose={() => setOpen(false)}>
      {children}
      {list.map((e) => <div className="tp-row" key={e.id}><i className={up[e.id] ? 'green' : 'red'} /><b>{e.name}</b><small>{e.url}</small><button onClick={() => setList(list.filter((x) => x.id !== e.id))}>삭제</button></div>)}
      <div className="tp-row"><input placeholder="이름" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="http://127.0.0.1:11434" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        <button disabled={!form.name || !/^https?:\/\//.test(form.url)} onClick={() => { setList([...list, { ...form, id: crypto.randomUUID() }]); setForm({ name: '', url: '' }); }}>추가</button></div>
      <small>추가한 엔진은 주소 응답 여부만 확인합니다.</small>
    </Modal></div>
  </>;
}

export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <time className="tp-clock">{now.toLocaleDateString('ko-KR')} {now.toLocaleTimeString('ko-KR', { hour12: false })}</time>;
}

interface Item { id: string; name: string; options: string[]; pick: string; on: boolean }
const item = (name: string, options: string[]): Item => ({ id: name, name, options, pick: options[0]!, on: true });
const BASE: Item[][] = [
  [item('장르', ['일상', '로맨스', '액션'])], [item('연출', ['기본', '클로즈업', '와이드'])],
  [item('데생 펜', ['연필', '둥근펜']), item('화풍', ['웹툰', '극화', '그림체'])],
  [item('펜선', ['G펜', '둥근펜', '먹선']), item('화풍', ['웹툰', '극화', '그림체'])],
  [item('컬러', ['셀 채색', '수채', '흑백'])], [item('말풍선', ['기본', '외침', '생각'])],
];

export function StageBar({ mode, setMode, stage, goStage, picking, editing, closePick }: { mode: string; setMode: (m: string) => void; stage: number; goStage: (i: number) => void; picking: boolean; editing: boolean; closePick: () => void }) {
  const s = useStudio();
  const [all, setAll] = useSaved<Record<string, Item[]>>('tp.items', {});
  const key = `${mode}:${stage}`;
  const items = all[key] ?? BASE[stage]!;
  const [open, setOpen] = useState('');
  const [edit, setEdit] = useState<Item | null>(null);
  const put = (it: Item) => setAll({ ...all, [key]: items.some((x) => x.id === it.id) ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it] });
  return <div className="tp-card tp-stages">
    <nav aria-label="진행 단계">{picking
      ? Object.keys(MODES).map((m) => <button key={m} className={m === mode ? 'on' : ''} onClick={() => { setMode(m); if (!editing) closePick(); }}>{m}</button>)
      : MODES[mode]!.map((n, i) => <button key={n} className={i === stage ? 'on' : ''} onClick={() => goStage(i)}>{n}{i < 5 && <em>→</em>}</button>)}</nav>
    <div className="tp-items">{items.filter((i) => i.on || editing).map((it) => <span key={it.id}>
      <button className={'tp-chip ' + (it.on ? '' : 'off')} onClick={() => (editing ? setEdit(it) : setOpen(open === it.id ? '' : it.id))}>{it.name}: {it.pick}</button>
      {open === it.id && !editing && <div className="tp-glass tp-drop">{it.options.map((o) => <button key={o} onClick={() => { put({ ...it, pick: o }); if (PENS[o]) s.setPen(o); setOpen(''); }}>{o}</button>)}</div>}
    </span>)}
      {editing && <button className="tp-chip" onClick={() => setEdit({ ...item('새 항목', ['기본']), id: crypto.randomUUID() })}>＋ 등록</button>}</div>
    {edit && <Modal title={`${mode} · ${MODES[mode]![stage]} 항목 설정`} onClose={() => setEdit(null)}>
      <label>이름<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
      <label>프리셋 (쉼표로 구분)<input value={edit.options.join(',')} onChange={(e) => setEdit({ ...edit, options: e.target.value.split(',') })} /></label>
      <label><input type="checkbox" checked={edit.on} onChange={(e) => setEdit({ ...edit, on: e.target.checked })} /> 작업창에 표시</label>
      <button className="tp-primary" onClick={() => { const options = edit.options.map((o) => o.trim()).filter(Boolean); if (!options.length || !edit.name.trim()) return; put({ ...edit, options, pick: options.includes(edit.pick) ? edit.pick : options[0]! }); setEdit(null); }}>저장</button>
    </Modal>}
  </div>;
}

/** [7-2] 다음 단계에 쓸 펜을 미리 정하고 실행합니다. */
export function NextStage({ mode, stage, goStage }: { mode: string; stage: number; goStage: (i: number) => void }) {
  const s = useStudio();
  const [pen, setPen] = useState('G펜');
  const [size, setSize] = useState(8);
  if (stage > 4) return <p>마지막 단계입니다.</p>;
  const run = () => {
    if (stage === 0) { dispatchEvent(new CustomEvent('tp-conti', { detail: 1 })); return; }
    goStage(stage + 1);
    s.setPen(pen); s.setSize(size);
    const ids = s.doc.scenes.flatMap((sc) => sc.cuts).filter((c) => c.note || c.bubbles.length || c.nodes.some((n) => n.name === '원본 그림' || n.name === 'AI 그림')).map((c) => c.id);
    setTimeout(() => dispatchEvent(new CustomEvent('tp-generate', { detail: ids })), 300);
  };
  return <div className="tp-next"><b>다음 단계: {MODES[mode]![stage + 1]}</b>
    <label>브러시 종류<select value={pen} onChange={(e) => setPen(e.target.value)}>{Object.keys(PENS).map((p) => <option key={p}>{p}</option>)}</select></label>
    <label>펜선 두께 {size}px<input type="range" min="1" max="40" value={size} onChange={(e) => setSize(+e.target.value)} /></label>
    <button className="tp-primary" onClick={run}>적용 / 다음 단계 실행</button></div>;
}

export function Splitter({ width, set, dir }: { width: number; set: (w: number) => void; dir: 1 | -1 }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  return <div className="tp-split" role="separator" aria-orientation="vertical"
    onPointerDown={(e: RPE<HTMLDivElement>) => { start.current = { x: e.clientX, w: width }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const a = start.current; if (a) set(Math.min(480, Math.max(150, a.w + dir * (e.clientX - a.x)))); }}
    onPointerUp={() => { start.current = null; }} />;
}
