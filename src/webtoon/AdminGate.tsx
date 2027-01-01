import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { checkAdminPassword } from '../lib/admin.functions';
import { WebControlRoom } from './WebControlRoom';
import { PasswordInput } from './PasswordInput';
import { createPortal } from 'react-dom';

type Bridge = { open: (password: string) => Promise<boolean>; notice: () => Promise<string> };
const bridge = () => (window as unknown as { tpAdmin?: Bridge }).tpAdmin;

// 웹과 PC 프로그램 모두 관리자 비밀번호로 관제실을 엽니다.
export function AdminGate({ children }: { children: ReactNode }) {
  const taps = useRef<number[]>([]);
  const [ask, setAsk] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [controlRoom, setControlRoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const failures = useRef(0);
  const lockedUntil = useRef(0);
  const checkPassword = useServerFn(checkAdminPassword);
  useEffect(() => { void bridge()?.notice().then(setNotice); }, []);

  const show = () => { setPassword(''); setError(''); setAsk(true); };
useEffect(() => {
  const key = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && (e.code === 'KeyK' || e.code === 'KeyA')) { e.preventDefault(); show(); } };
  addEventListener('keydown', key, true); addEventListener('tp-admin-open', show);
  return () => { removeEventListener('keydown', key, true); removeEventListener('tp-admin-open', show); };
}, []);
const tap = () => {
        const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 3000), now];
    if (taps.current.length >= 5) { taps.current = []; show(); }
  };
  const submit = async () => {
    if (submitting.current) return;
    if (Date.now() < lockedUntil.current) { setError('1분간 잠겨 있습니다. 잠시 후 다시 시도하세요.'); return; }
    if (!password) { setError('관리자 비밀번호를 입력하세요.'); return; }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const desktop = bridge();
      const allowed = desktop ? await desktop.open(password) : await checkPassword({ data: { password } });
      if (allowed) {
        failures.current = 0;
        setAsk(false);
        setPassword('');
        if (!desktop) setControlRoom(true);
      } else {
        failures.current += 1;
        if (failures.current >= 5) { lockedUntil.current = Date.now() + 60000; failures.current = 0; }
        setError('비밀번호가 다릅니다. 5번 틀리면 1분간 잠깁니다.');
      }
    } catch {
      setError('비밀번호 확인에 실패했습니다. 인터넷 연결을 확인하고 다시 시도하세요.');
    } finally { submitting.current = false; setBusy(false); }
  };
  return <>
    <span style={{ display: 'contents' }} onClick={tap}>{children}</span>
    {notice && <div role="status" style={{ position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 95, padding: '6px 14px', borderRadius: '0 0 10px 10px', background: '#f7c873', color: '#222', fontSize: 13 }}>
      📢 {notice} <button aria-label="공지 닫기" onClick={() => setNotice('')}>×</button></div>}
    {ask && createPortal(<div className="fixed inset-0 w-screen h-screen flex items-center justify-center bg-black/70 backdrop-blur-sm z-[9999]">
      <form role="dialog" aria-modal="true" aria-label="관리자 인증" className="w-[360px] max-w-[92vw] rounded-2xl border bg-card p-6 text-card-foreground shadow-2xl" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label htmlFor="admin-password" className="mb-2 block text-sm font-bold">관리자 비밀번호</label>
        <PasswordInput id="admin-password" autoFocus maxLength={256} disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); if (e.key === 'Escape' && !busy) setAsk(false); }} />
        <p role="alert" className="min-h-5 py-1 text-xs text-red-400">{error}</p>
        <div className="mt-2 flex justify-end gap-3">
          <button type="button" className="min-w-20 rounded-lg border px-4 py-2 text-sm" disabled={busy} onClick={() => setAsk(false)}>취소</button>
          <button type="submit" className="min-w-20 rounded-lg border border-blue-500 bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy}>{busy ? '확인 중…' : '확인'}</button>
        </div>
      </form>
    </div>, document.body)}
    {controlRoom && <WebControlRoom onClose={() => setControlRoom(false)} />}
  </>;
}
