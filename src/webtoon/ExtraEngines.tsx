// 엔진 설치 도우미의 추가 엔진 영역: 승인 코드, 설치, 재시도, ON/OFF
import { useCallback, useEffect, useState } from 'react';
import { rpc } from './bridge';

export type Extra = { id: string; name: string; locked: boolean; unlocked: boolean; installed: boolean; on: boolean };

export function ExtraEngines() {
  const [list, setList] = useState<Extra[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const [bar, setBar] = useState<{ pct: number; message: string } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => rpc('engineList').then(setList, () => {}), []);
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
    await act('engineInstall', pick);
    clearInterval(t); setBusy(false);
  };
  if (!list.length) return null;
  return <fieldset className="space-y-1 border-t pt-2 text-xs">
    <legend className="font-bold">추가 엔진</legend>
    {list.map((e) => <div key={e.id} className="flex flex-wrap items-center gap-1">
      {e.unlocked ? <label className="flex-1"><input type="checkbox" disabled={busy || e.installed} checked={e.installed || pick.includes(e.id)}
        onChange={(x) => setPick((p) => (x.target.checked ? [...p, e.id] : p.filter((i) => i !== e.id)))} /> {e.name}{e.installed ? ' (설치됨)' : ''}</label>
        : <button type="button" className="flex-1 text-left" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? '' : e.id)}>🔒 {e.name}</button>}
      {!e.unlocked && open === e.id && <div className="flex w-full gap-1"><input autoFocus className="min-w-0 flex-1 rounded border bg-card px-1" inputMode="numeric" maxLength={6} placeholder="6자리 승인 코드" value={codes[e.id] ?? ''} onChange={(x) => setCodes({ ...codes, [e.id]: x.target.value })} />
        <button type="button" className="shrink-0 whitespace-nowrap rounded border px-2" onClick={() => void act('engineRedeem', e.id, codes[e.id] ?? '').then(() => dispatchEvent(new Event('tp-gate')))}>확인</button></div>}
      {e.installed && <button type="button" role="switch" aria-checked={e.on} className="rounded border px-2" onClick={() => void act('engineToggle', e.id, !e.on)}>{e.on ? 'ON' : 'OFF'}</button>}
    </div>)}
    <button type="button" className="w-full rounded-md border px-2 py-1" disabled={busy || !pick.length} onClick={() => void install()}>{error ? '재시도' : '설치 시작'}</button>
    {bar && <><progress className="w-full" max={100} value={bar.pct} /><p>{bar.pct}%</p><pre className="whitespace-pre-wrap">{log.join('\n')}</pre></>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
