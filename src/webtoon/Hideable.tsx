// 0.7초 꾹 누르면 [✕ 바에서 숨기기] (원본은 지우지 않습니다)
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setMeta } from './configStore';

export function Hideable({ id, children }: { id: string; children: ReactNode }) {
  const [badge, setBadge] = useState(false);
  const timer = useRef(0), held = useRef(false), touch = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => {
    if (!badge) return stop;
    const t = setTimeout(() => setBadge(false), 4000);
    return () => clearTimeout(t);
  }, [badge]);
  return <span className="tp-hold" onPointerLeave={stop} onPointerUp={stop} onPointerCancel={stop}
    onPointerDown={(e) => { held.current = false; touch.current = e.pointerType !== 'mouse'; if (e.button === 0) timer.current = window.setTimeout(() => { held.current = true; setBadge(true); }, 700); }}
    onClickCapture={(e) => { if (held.current) { held.current = false; e.preventDefault(); e.stopPropagation(); } }}
    onContextMenuCapture={(e) => { if (touch.current) { e.preventDefault(); e.stopPropagation(); } }}>
    {children}
    {badge && <button type="button" className="tp-hide" onPointerDown={(e) => e.stopPropagation()} onClick={() => { setMeta(id, { hidden: true }); setBadge(false); }}>✕ 바에서 숨기기</button>}
  </span>;
}
