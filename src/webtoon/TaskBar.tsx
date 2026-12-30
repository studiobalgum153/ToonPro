import { useEffect, useState, useSyncExternalStore } from 'react';
import { dismiss, getTask, subscribe } from './taskMonitor';

export function TaskBar() {
  const t = useSyncExternalStore(subscribe, getTask, () => null);
  const [now, setNow] = useState(0);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);
  if (!t) return null;
  const sec = Math.max(0, Math.floor((now - t.start) / 1000));
  const restart = (window as unknown as { tp?: { restart?: () => Promise<void> } }).tp?.restart;
  const btn = 'rounded-md border px-2 py-1';
  return <div role={t.error ? 'alert' : 'status'} className={`fixed bottom-4 left-1/2 z-50 w-[420px] max-w-[94vw] -translate-x-1/2 space-y-2 rounded-lg border bg-card p-3 text-xs shadow-2xl ${t.error ? 'border-red-500' : ''}`}>
    <div className="flex justify-between font-bold"><span>{t.title}{t.error ? ' 실패' : t.pct === null ? '' : ` ${t.pct}%`}</span>
      {!t.error && <span>{String(Math.floor(sec / 60)).padStart(2, '0')}:{String(sec % 60).padStart(2, '0')}</span>}</div>
    {t.error ? <p className="break-keep text-red-500">{t.error}</p> : <><progress className="w-full" max={100} value={t.pct ?? undefined} /><p>{t.step}</p></>}
    <div className="flex justify-end gap-1">{t.error ? <>
      {restart && <button className={btn} onClick={() => void restart()}>엔진 다시 켜기</button>}
      <button className={btn} onClick={t.retry}>재시도</button><button className={btn} onClick={dismiss}>닫기</button>
    </> : <button className={btn} onClick={t.cancel}>작업 취소</button>}</div>
  </div>;
}
