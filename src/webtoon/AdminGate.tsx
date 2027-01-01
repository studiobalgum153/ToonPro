import { useEffect, useRef, useState, type ReactNode } from 'react';

type Bridge = { open: (password: string) => Promise<boolean>; notice: () => Promise<string> };
const bridge = () => (window as unknown as { tpAdmin?: Bridge }).tpAdmin;

// 로고를 3초 안에 7번 누르면 관리자 비밀번호 창 (PC 프로그램에서만). 공지 배너도 여기서 띄웁니다.
export function AdminGate({ children }: { children: ReactNode }) {
  const taps = useRef<number[]>([]);
  const [ask, setAsk] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { void bridge()?.notice().then(setNotice); }, []);

  const show = () => { setPassword(''); setError(bridge() ? '' : '관제실은 설치 프로그램(.exe)에서만 열 수 있습니다.'); setAsk(true); };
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
    if (!bridge()) setError('관제실은 설치 프로그램(.exe)에서만 열 수 있습니다.');
else if (await bridge()!.open(password)) setAsk(false);
    else setError('비밀번호가 다릅니다. 5번 틀리면 1분간 잠깁니다.');
  };
  return <>
    <span style={{ display: 'contents' }} onClick={tap}>{children}</span>
    {notice && <div role="status" style={{ position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 95, padding: '6px 14px', borderRadius: '0 0 10px 10px', background: '#f7c873', color: '#222', fontSize: 13 }}>
      📢 {notice} <button aria-label="공지 닫기" onClick={() => setNotice('')}>×</button></div>}
    {ask && <div style={{ position: 'fixed', inset: 0, zIndex: 2147483600, background: '#000a', display: 'grid', placeItems: 'center' }}>
      <div role="dialog" aria-modal="true" aria-label="관리자 인증" className="bg-card text-card-foreground" style={{ padding: 20, borderRadius: 12, width: 320 }}>
        <p>관리자 비밀번호</p>
        <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submit(); if (e.key === 'Escape') setAsk(false); }} style={{ width: '100%', margin: '8px 0', padding: 8, border: '1px solid var(--border)' }} />
        <p style={{ color: '#e66', fontSize: 12 }}>{error}</p>
        <button className="chip" onClick={() => void submit()}>확인</button> <button className="chip" onClick={() => setAsk(false)}>취소</button>
      </div>
    </div>}
  </>;
}
