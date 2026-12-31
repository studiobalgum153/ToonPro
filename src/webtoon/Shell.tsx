// Step 1: ToonPro 스튜디오 셸 (설계도 A, 1, 5, 7-2, 8, 4-1, 4-2 구역)
import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react';
import { useStudio, PENS } from './store';
import { webTp } from './comfy';
import type { Status } from './Engine';
import { LineFix, InkBar } from './Pipeline';
import { FloatWindow } from './FloatWindow';
import { RecipeChips } from './aiSystems';
import { FLOW, modeLabel, stepName, Presets } from './studio';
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

export function Modal({ title, onClose, children, open = true }: { title: string; onClose: () => void; children: ReactNode; open?: boolean }) {
  return <FloatWindow open={open} title={title} onClose={onClose}>
    <div className="tp-modal"><header><b>{title}</b><button aria-label="닫기" onClick={onClose}>✕</button></header>{children}</div></FloatWindow>;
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
    <button className="tp-led" aria-label={`엔진 상태: ${text}`} title={`엔진 상태: ${text} · 눌러서 엔진 세팅`} onClick={() => setOpen(true)}><i className={total} /></button>
    {/* 엔진 버튼은 자동 생성 이벤트를 받으므로 항상 마운트합니다 */}
    <Modal open={open} title="엔진 세팅" onClose={() => setOpen(false)}>
      {children}
      {list.map((e) => <div className="tp-row" key={e.id}><i className={up[e.id] ? 'green' : 'red'} /><b>{e.name}</b><small>{e.url}</small><button onClick={() => setList(list.filter((x) => x.id !== e.id))}>삭제</button></div>)}
      <div className="tp-row"><input placeholder="이름" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="http://127.0.0.1:11434" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        <button disabled={!form.name || !/^https?:\/\//.test(form.url)} onClick={() => { setList([...list, { ...form, id: crypto.randomUUID() }]); setForm({ name: '', url: '' }); }}>추가</button></div>
      <small>추가한 엔진은 주소 응답 여부만 확인합니다.</small>
    </Modal>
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
  [item('데생 도구', ['연필', '둥근펜'])],
  [],
  [item('컬러', ['셀 채색', '수채', '흑백'])], [item('말풍선', ['기본', '외침', '생각'])],
];

export function StageBar({ mode, setMode, stage, goStage, picking, editing, closePick }: { mode: string; setMode: (m: string) => void; stage: number; goStage: (i: number) => void; picking: boolean; editing: boolean; closePick: () => void }) {
  const s = useStudio();
  const [all, setAll] = useSaved<Record<string, Item[]>>('tp.items', {});
  const key = `${mode}:${stage}`;
  const items = all[key] ?? BASE[stage]!;
  const [open, setOpen] = useState('');
  const [at, setAt] = useState({ left: 0, top: 0 });
  const [edit, setEdit] = useState<Item | null>(null);
  const put = (it: Item) => setAll({ ...all, [key]: items.some((x) => x.id === it.id) ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it] });
  return <>
    <div className="tp-card tp-stages"><nav aria-label="진행 단계">{FLOW[mode]!.map((x, i) => <button key={x.name} className={x.code === stage ? 'on' : ''} onClick={() => goStage(x.code)}>{x.name}{i < FLOW[mode]!.length - 1 && <em>→</em>}</button>)}</nav></div>
    <div className="tp-card tp-items" aria-label={picking ? '콘텐츠 분야' : '단계별 설정'}>{picking
      ? Object.keys(FLOW).map((m) => <button key={m} className={'tp-chip ' + (m === mode ? 'on' : '')} onClick={() => { setMode(m); closePick(); }}>{modeLabel(m)}</button>)
      : <><Presets key={key} mode={mode} stage={stage} />{stage===2&&!editing&&<LineFix/>}{stage===3&&!editing&&<InkBar/>}{items.filter((i) => i.on || editing).map((it) => <span key={it.id}>
      <button className={'tp-chip ' + (it.on ? '' : 'off')} onClick={(e) => { if (editing) return setEdit(it); const r = e.currentTarget.getBoundingClientRect(); setAt({ left: r.left, top: r.bottom + 4 }); setOpen(open === it.id ? '' : it.id); }}>{it.name}: {it.pick}</button>
      {open === it.id && !editing && <div className="tp-glass tp-drop" style={at}>{it.options.map((o) => <button key={o} onClick={() => { put({ ...it, pick: o }); if (PENS[o]) s.setPen(o); setOpen(''); }}>{o}</button>)}</div>}
    </span>)}
      {editing && <button className="tp-chip" onClick={() => setEdit({ ...item('새 항목', ['기본']), id: crypto.randomUUID() })}>＋ 등록</button>}<RecipeChips/></>}</div>
    {edit && <Modal title={`${mode} · ${stepName(mode, stage)} 항목 설정`} onClose={() => setEdit(null)}>
      <label>이름<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
      <label>프리셋 (쉼표로 구분)<input value={edit.options.join(',')} onChange={(e) => setEdit({ ...edit, options: e.target.value.split(',') })} /></label>
      <label><input type="checkbox" checked={edit.on} onChange={(e) => setEdit({ ...edit, on: e.target.checked })} /> 작업창에 표시</label>
      <button className="tp-primary" onClick={() => { const options = edit.options.map((o) => o.trim()).filter(Boolean); if (!options.length || !edit.name.trim()) return; put({ ...edit, options, pick: options.includes(edit.pick) ? edit.pick : options[0]! }); setEdit(null); }}>저장</button>
    </Modal>}
  </>;
}

export function Splitter({ width, set, dir }: { width: number; set: (w: number) => void; dir: 1 | -1 }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  return <div className="tp-split" role="separator" aria-orientation="vertical"
    onPointerDown={(e: RPE<HTMLDivElement>) => { start.current = { x: e.clientX, w: width }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const a = start.current; if (a) set(Math.min(480, Math.max(150, a.w + dir * (e.clientX - a.x)))); }}
    onPointerUp={() => { start.current = null; }} />;
}
