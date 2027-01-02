// 엔진 설치 도우미의 추가 엔진 영역: 승인 코드, 설치, 재시도, ON/OFF
import { useCallback, useEffect, useState } from 'react';
import { rpc } from './bridge';

export type Extra = { id: string; name: string; locked: boolean; unlocked: boolean; installed: boolean; on: boolean; picked?: boolean };

// 체크·ON 상태는 이 브라우저(localStorage)와 연결 도우미 설정 양쪽에 바로 저장해, 창을 닫았다 열어도 유지합니다.
const PICK = 'tp.enginePick', LIST = 'tp.engineList';
const saved = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const keep = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 불가 환경 */ } };
/** 온라인 AI 웹허브(라이트): 설치·승인 코드 없이 인터넷만 있으면 켜집니다. */
export const isHub = (id: string) => id === 'ai' || id === 'online';

export function ExtraEngines() {
  const [list, setList] = useState<Extra[]>(() => saved<Extra[]>(LIST) ?? []);
  const [pick, setPick] = useState<string[]>(() => saved<string[]>(PICK) ?? []);
  const choose = (next: string[]) => { setPick(next); keep(PICK, next); void rpc('enginePick', next).catch(() => {}); };
  const show = (next: Extra[]) => { setList(next); keep(LIST, next); };
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const [bar, setBar] = useState<{ pct: number; message: string } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => rpc('engineList').then((next: Extra[]) => {
    show(next);
    // 이 브라우저에 기록이 없으면(다른 브라우저에서 체크한 경우) 연결 도우미에 저장된 체크를 가져옵니다.
    if (saved<string[]>(PICK) === null) { const mine = next.filter((e) => e.picked).map((e) => e.id); setPick(mine); keep(PICK, mine); }
  }, () => {}), []);
  useEffect(() => { void load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const act = async (method: string, ...args: unknown[]) => {
    setError('');
    try { await rpc(method, ...args); } catch (e) { setError((e as Error).message); }
    await load();
  };
  const install = async () => {
    setBusy(true); setLog([]);
    const t = setInterval(async () => {
      const p = await rpc('progress').catch(() => null);
      if (!p?.message) return;
      setBar(p);
      setLog((l) => (l.at(-1) === p.message ? l : [...l, p.message].slice(-8)));
    }, 1000);
    await act('engineInstall', todo);
    clearInterval(t); setBusy(false);
  };
  const todo = pick.filter((id) => list.some((e) => e.id === id && e.unlocked && !e.installed && !isHub(e.id)));
  const toggle = (e: Extra) => { show(list.map((x) => (x.id === e.id ? { ...x, on: !e.on } : x))); void act('engineToggle', e.id, !e.on); };
  if (!list.length) return null;
  return <fieldset className="space-y-1 border-t pt-2 text-xs">
    <legend className="font-bold">추가 엔진</legend>
    {list.map((e) => <div key={e.id} className="flex flex-wrap items-center gap-1">
      {isHub(e.id) ? <span className="flex-1">🌐 {e.name} <small>(설치 불필요 · 인터넷 연결 시 자동 ON)</small></span>
        : e.unlocked ? <label className="flex-1"><input type="checkbox" disabled={busy || e.installed} checked={e.installed || pick.includes(e.id)}
        onChange={(x) => choose(x.target.checked ? [...pick.filter((i) => i !== e.id), e.id] : pick.filter((i) => i !== e.id))} /> {e.name}{e.installed ? ' (설치됨)' : ''}</label>
        : <button type="button" className="flex-1 text-left" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? '' : e.id)}>🔒 {e.name}</button>}
      {!isHub(e.id) && !e.unlocked && open === e.id && <div className="flex w-full gap-1"><input autoFocus className="min-w-0 flex-1 rounded border bg-card px-1" inputMode="numeric" maxLength={6} placeholder="6자리 승인 코드" value={codes[e.id] ?? ''} onChange={(x) => setCodes({ ...codes, [e.id]: x.target.value })} />
        <button type="button" className="shrink-0 whitespace-nowrap rounded border px-2" onClick={() => void act('engineRedeem', e.id, codes[e.id] ?? '').then(() => dispatchEvent(new Event('tp-gate')))}>확인</button></div>}
      {!isHub(e.id) && e.installed && <button type="button" role="switch" aria-checked={e.on} aria-label={`${e.name} 사용`} className="rounded border px-2" onClick={() => toggle(e)}>{e.on ? 'ON' : 'OFF'}</button>}
    </div>)}
    <button type="button" className="w-full rounded-md border px-2 py-1" disabled={busy || !todo.length} onClick={() => void install()}>{error ? '재시도' : '설치 시작'}</button>
    {bar && <><progress className="w-full" max={100} value={bar.pct} /><p>{bar.pct}%</p><pre className="whitespace-pre-wrap">{log.join('\n')}</pre></>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
