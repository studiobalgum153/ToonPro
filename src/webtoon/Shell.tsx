// Step 1: ToonPro 스튜디오 셸 (설계도 A, 1, 5, 7-2, 8, 4-1, 4-2 구역)
import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react';
import { useStudio, PENS } from './store';
import { comfyUrl } from './ComfyHelper';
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
type Light = 'green' | 'yellow' | 'red';
interface Row { id: string; name: string; url: string; state: Light; note: string; extra?: boolean }
const SAY = { green: '정상연동', yellow: '준비중', red: '연결안됨' };
const get = (url: string, init?: RequestInit) => fetch(url, { signal: AbortSignal.timeout(3000), ...init }).then((r) => r.type === 'opaque' || r.ok, () => false);
/** 응답은 있는데 접속이 거절되면(CORS) 노란불로 구분합니다. */
async function probe(url: string): Promise<[Light, string]> {
  if (await get(url)) return ['green', ''];
  if (await get(url, { mode: 'no-cors' })) return ['yellow', `켜져 있지만 접속이 차단됐습니다. 엔진의 CORS 허용 주소에 ${location.origin} 을 추가하세요.`];
  return ['red', '응답이 없습니다. 엔진이 꺼져 있는지 확인하세요.'];
}
async function picture(): Promise<[Light, string]> {
  if (!window.tp) return probe(`${comfyUrl()}/system_stats`);
  if ((await window.tp.status()) === 'connected') return ['green', ''];
  const d = await window.tp.diagnose?.();
  if (!d) return ['red', '응답이 없습니다. PC 프로그램을 다시 시작해 주세요.'];
  if (!d.installed) return ['red', `그림 엔진 파일을 찾지 못했습니다: ${d.dir}`];
  return d.running ? ['yellow', '실행 중입니다. 모델을 읽는 동안 기다려 주세요.'] : ['red', `실행이 멈췄습니다. ${d.log}`];
}

/** 사운드 엔진: 주소를 비워 두면 흔히 쓰는 로컬 TTS 포트를 차례로 확인합니다. */
const SOUND = ['http://127.0.0.1:9880', 'http://127.0.0.1:8880', 'http://127.0.0.1:7851', 'http://127.0.0.1:8020', 'http://127.0.0.1:50021'];
async function sound(custom: string): Promise<Row> {
  const urls = custom ? [custom] : SOUND;
  const ok = await Promise.all(urls.map((u) => get(u, { mode: 'no-cors' })));
  const hit = urls[ok.indexOf(true)];
  return { id: 'sound', name: '사운드 엔진 (TTS/오디오)', url: hit ?? (custom || '자동 감지'), state: hit ? 'green' : 'red', note: hit ? '' : '응답하는 사운드 엔진이 없습니다. 엔진을 켜거나 아래에 주소를 입력하세요.' };
}

export function EngineLed() {
  const [soundUrl, setSoundUrl] = useSaved('tp.soundUrl', '');
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [list, setList] = useSaved<Extra[]>('tp.engines', []);
  const [form, setForm] = useState({ name: '', url: '' });
  const [busy, setBusy] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const fail = (): [Light, string] => ['red', '상태를 확인하지 못했습니다.'];
      const next: Row[] = await Promise.all([
        probe('http://127.0.0.1:11434/api/version').then(([state, note]) => ({ id: 'text', name: '글 엔진 (Ollama)', url: 'http://127.0.0.1:11434', state, note })),
        picture().catch(fail).then(([state, note]) => ({ id: 'image', name: '그림 엔진 (ComfyUI)', url: window.tp ? 'http://127.0.0.1:8188' : comfyUrl(), state, note })),
        sound(soundUrl),
        ...list.map(async (e) => { const ok = await get(e.url, { mode: 'no-cors' }); return { ...e, state: (ok ? 'green' : 'red') as Light, note: '', extra: true }; }),
      ]);
      if (live) setRows(next);
    };
    void check();
    const t = setInterval(check, 5000);
    return () => { live = false; clearInterval(t); };
  }, [list, tick, soundUrl]);
  const retry = async (id: string) => {
    setBusy(id);
    try { if (id === 'image') await window.tp?.restart(); } catch { /* 상태 표시로 알립니다 */ }
    setBusy(''); setTick((v) => v + 1);
  };
  return <>
    <button className="tp-led" aria-label="엔진 세팅 열기" onClick={() => setOpen(true)}>{rows.map((r) => <span key={r.id} title={`${r.name}: ${SAY[r.state]}`}><i className={r.state} /></span>)}</button>
    <Modal open={open} title="엔진 세팅" onClose={() => setOpen(false)}>
      {rows.map((r) => <div key={r.id}>
        <div className="tp-row"><i className={r.state} title={SAY[r.state]} /><b>{r.name}</b><small>{r.url}</small>
          {r.state !== 'green' && <button className="tp-chip" disabled={busy === r.id} onClick={() => void retry(r.id)}>{r.id === 'image' && window.tp ? '실행 / 재연결' : '재연결'}</button>}
          {r.id === 'image' && r.state === 'red' && window.tp && <button className="tp-chip" onClick={() => void window.tp!.connect().then(() => setTick((v) => v + 1), (e) => alert(e.message))}>폴더 연결</button>}
          {r.extra && <button className="tp-chip" onClick={() => setList(list.filter((x) => x.id !== r.id))}>삭제</button>}
        </div>
        {r.id === 'sound' && <input key={soundUrl} defaultValue={soundUrl} aria-label="사운드 엔진 주소" placeholder="주소 URL (비우면 자동 감지) 입력 후 Enter" onKeyDown={(e) => { if (e.key === 'Enter') { const v = e.currentTarget.value.trim(); if (!v || /^https?:\/\//.test(v)) { setSoundUrl(v); setTick((n) => n + 1); } } }} />}
        {r.note && <small style={{ display: 'block', wordBreak: 'break-all' }}>{r.note}</small>}
      </div>)}
      <button className="tp-primary" onClick={() => dispatchEvent(new Event('tp-engine-setup'))}>엔진 설치 도우미</button>
      <div className="tp-row"><input placeholder="이름" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="주소 URL" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        <button className="tp-chip" disabled={!form.name || !/^https?:\/\//.test(form.url)} onClick={() => { setList([...list, { ...form, id: crypto.randomUUID() }]); setForm({ name: '', url: '' }); }}>추가</button></div>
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
