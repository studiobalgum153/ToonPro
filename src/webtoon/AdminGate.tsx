import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { checkAdminPassword } from '../lib/admin.functions';
import { WebControlRoom } from './WebControlRoom';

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
  const key = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && e.code === 'KeyK') { e.preventDefault(); show(); } };
  addEventListener('keydown', key, true); addEventListener('tp-admin-open', show);
  return () => { removeEventListener('keydown', key, true); removeEventListener('tp-admin-open', show); };
}, []);
const tap = () => {
        const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 3000), now];
    if (taps.current.length >= 5) { taps.current = []; show(); }
  };
  const submit = async (secret = password) => {
    if (submitting.current) return;
    if (Date.now() < lockedUntil.current) { setError('1분간 잠겨 있습니다. 잠시 후 다시 시도하세요.'); return; }
    if (!secret) { setError('비밀번호를 입력하거나 키파일을 선택하세요.'); return; }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const desktop = bridge();
      const allowed = desktop ? await desktop.open(secret) : await checkPassword({ data: { password: secret } });
      if (allowed) {
        failures.current = 0;
        setAsk(false);
        setPassword('');
        if (!desktop) setControlRoom(true);
      } else {
        failures.current += 1;
        if (failures.current >= 5) { lockedUntil.current = Date.now() + 60000; failures.current = 0; }
        setError(secret === password ? '비밀번호가 다릅니다. 5번 틀리면 1분간 잠깁니다.' : '키파일이 다릅니다. 5번 틀리면 1분간 잠깁니다.');
      }
    } catch {
      setError('비밀번호 확인에 실패했습니다. 인터넷 연결을 확인하고 다시 시도하세요.');
    } finally { submitting.current = false; setBusy(false); }
  };
  return <>
    <span style={{ display: 'contents' }} onClick={tap}>{children}</span>
    {notice && <div role="status" style={{ position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 95, padding: '6px 14px', borderRadius: '0 0 10px 10px', background: '#f7c873', color: '#222', fontSize: 13 }}>
      📢 {notice} <button aria-label="공지 닫기" onClick={() => setNotice('')}>×</button></div>}
    {ask && <div style={{ position: 'fixed', inset: 0, zIndex: 2147483600, background: '#000a', display: 'grid', placeItems: 'center' }}>
      <form role="dialog" aria-modal="true" aria-label="관리자 인증" className="bg-card text-card-foreground" onSubmit={(e) => { e.preventDefault(); void submit(); }} style={{ padding: 20, borderRadius: 12, width: 320 }}>
        <label htmlFor="admin-password">관리자 비밀번호</label>
        <input id="admin-password" type="password" autoFocus maxLength={256} disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); if (e.key === 'Escape' && !busy) setAsk(false); }} style={{ width: '100%', margin: '8px 0', padding: 8, border: '1px solid var(--border)' }} />
        <label style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>또는 키파일로 열기
          <input type="file" accept=".key" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > 256) { setError('관제실 키파일이 아닙니다.'); return; }
            void file.text().then((t) => submit(t.trim())).catch(() => setError('키파일을 읽지 못했습니다.'));
          }} style={{ display: 'block', marginTop: 4 }} />
        </label>
        <p role="alert" style={{ color: '#e66', fontSize: 12 }}>{error}</p>
        <button className="chip" type="submit" disabled={busy}>{busy ? '확인 중…' : '확인'}</button> <button className="chip" type="button" disabled={busy} onClick={() => setAsk(false)}>취소</button>
      </form>
    </div>}
    {controlRoom && <WebControlRoom onClose={() => setControlRoom(false)} />}
  </>;
}
