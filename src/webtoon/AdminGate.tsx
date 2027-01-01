import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { checkAdminPassword } from '../lib/admin.functions';
import { WebControlRoom } from './WebControlRoom';

type Bridge = { open: (password: string) => Promise<boolean>; notice: () => Promise<string> };
const bridge = () => (window as unknown as { tpAdmin?: Bridge }).tpAdmin;

// 로고 연속 클릭이나 관리자 단축키로 웹과 PC에서 같은 비밀번호 창을 엽니다.
export function AdminGate({ children }: { children: ReactNode }) {
  const taps = useRef<number[]>([]);
  const [ask, setAsk] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [webOpen, setWebOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const attempts = useRef({ fails: 0, lockedUntil: 0 });
  const checkPassword = useServerFn(checkAdminPassword);
  useEffect(() => { void bridge()?.notice().then(setNotice); }, []);

  const show = () => { setPassword(''); setError(''); setAsk(true); };
useEffect(() => {
  const key = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && e.code === 'KeyK') { e.preventDefault(); show(); } };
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
    if (!password) { setError('관리자 비밀번호를 입력하세요.'); return; }
    if (Date.now() < attempts.current.lockedUntil) { setError('1분 후 다시 시도하세요.'); return; }
    submitting.current = true; setBusy(true); setError('');
    try {
      const desktop = bridge();
      const allowed = desktop ? await desktop.open(password) : await checkPassword({ data: { password } });
      if (allowed) {
        attempts.current.fails = 0;
        setPassword(''); setAsk(false);
        if (!desktop) setWebOpen(true);
      } else {
        if (++attempts.current.fails >= 5) { attempts.current.fails = 0; attempts.current.lockedUntil = Date.now() + 60000; }
        setError('비밀번호가 다릅니다. 5번 틀리면 1분간 잠깁니다.');
      }
    } catch { setError('관리자 확인에 실패했습니다. 연결 상태를 확인하고 다시 시도하세요.'); }
    finally { submitting.current = false; setBusy(false); }
  };
  return <>
    <span style={{ display: 'contents' }} onClick={tap}>{children}</span>
    {notice && <div role="status" style={{ position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 95, padding: '6px 14px', borderRadius: '0 0 10px 10px', background: '#f7c873', color: '#222', fontSize: 13 }}>
      📢 {notice} <button aria-label="공지 닫기" onClick={() => setNotice('')}>×</button></div>}
    {webOpen && <WebControlRoom onClose={() => setWebOpen(false)} />}
    {ask && <div style={{ position: 'fixed', inset: 0, zIndex: 2147483600, background: '#000a', display: 'grid', placeItems: 'center' }}>
      <div role="dialog" aria-modal="true" aria-label="관리자 인증" className="bg-card text-card-foreground" style={{ padding: 20, borderRadius: 12, width: 320 }}>
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label htmlFor="tp-admin-password">관리자 비밀번호</label>
        <input id="tp-admin-password" type="password" disabled={busy} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setAsk(false); if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); }} style={{ width: '100%', margin: '8px 0', padding: 8, border: '1px solid var(--border)' }} />
        <p style={{ color: '#e66', fontSize: 12 }}>{error}</p>
        <button className="chip" type="submit" disabled={busy}>{busy ? '확인 중…' : '확인'}</button> <button className="chip" type="button" onClick={() => setAsk(false)}>취소</button>
        </form>
      </div>
    </div>}
  </>;
}
