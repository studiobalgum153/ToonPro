import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { rpc } from './bridge';

type States = Record<string, 'open' | 'locked' | 'hidden'>;
const call = (method: string, ...args: unknown[]): Promise<any> => {
  const exe = (window as unknown as { tpGate?: (m: string, ...a: unknown[]) => Promise<any> }).tpGate;
  return exe ? exe(method, ...args) : rpc(method, ...args);
};
async function fetchStates(): Promise<States> {
  try { return await call('gateStates'); } catch {
    const { data, error } = await (supabase.rpc as any).call(supabase, 'engine_states');
    if (error) throw error;
    return data as States;
  }
}
function useStates() {
  const [s, set] = useState<States>(() => { try { return JSON.parse(localStorage.getItem('tp.gate') ?? '{}'); } catch { return {}; } });
  useEffect(() => {
    const load = () => void fetchStates().then((v) => { set(v); localStorage.setItem('tp.gate', JSON.stringify(v)); }, () => {});
    load();
    const t = setInterval(load, 15000);
    addEventListener('tp-gate', load);
    return () => { clearInterval(t); removeEventListener('tp-gate', load); };
  }, []);
  return s;
}
export function Gated({ id, children }: { id: string; children: ReactNode }) {
  const s = useStates()[id];
  if (s === 'hidden') return null;
  if (s === 'locked') return <button type="button" className="rounded-md border px-2 py-1 text-xs opacity-70" onClick={() => dispatchEvent(new Event('tp-engine-setup'))}>🔒 승인 코드 필요</button>;
  return <>{children}</>;
}
const NAMES: Record<string, string> = { text: '글 엔진', image: '그림 엔진', audio: '사운드 엔진', lora: 'LoRA 학습 엔진', motion: '애니메이션 & 모션 엔진', tts: '성우 TTS' };
export function GateLock() {
  const states = useStates();
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const send = async (id: string) => {
    try { await call('engineRedeem', id, codes[id] ?? ''); dispatchEvent(new Event('tp-gate')); setMsg('확인했습니다. 잠시 후 반영됩니다.'); }
    catch (e) { setMsg((e as Error).message); }
  };
  const locked = Object.keys(states).filter((id) => states[id] === 'locked');
  if (!locked.length) return null;
  return <div className="space-y-1 rounded-lg border p-2 text-xs">
    {locked.map((id) => <div key={id} className="flex gap-1"><span className="flex-1">🔒 {NAMES[id] ?? id}</span>
      <input className="w-24 rounded border bg-transparent px-1" maxLength={6} placeholder="6자리 코드" value={codes[id] ?? ''} onChange={(e) => setCodes({ ...codes, [id]: e.target.value })} />
      <button type="button" className="rounded border px-2" onClick={() => void send(id)}>확인</button></div>)}
    <p role="status">{msg}</p>
  </div>;
}
