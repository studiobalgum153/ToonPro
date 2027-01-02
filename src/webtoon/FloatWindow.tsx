// 설정창 공용: 프로그램 창 밖으로 옮길 수 있는 독립 새 창. 팝업이 막히면 끌어 옮기는 떠 있는 창으로 대신합니다.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { translate } from './prefs';

const Opener = createContext<Window | null>(null);
let seq = 0;

function mirror(to: Document) {
  to.head.replaceChildren(...[...document.querySelectorAll('style,link[rel="stylesheet"]')].map((n) => to.importNode(n, true)));
  for (const a of [...document.documentElement.attributes]) to.documentElement.setAttribute(a.name, a.value);
  to.body.className = document.body.className;
  to.body.style.cssText = 'margin:0;background:var(--bg-panel);color:var(--text-primary);overflow:auto';
}

export function FloatWindow({ open, title, onClose, onWindow, width = 480, height = 620, top = false, anchor = false, children }: {
  open: boolean; title: string; onClose: () => void; onWindow?: (w: Window | null) => void; width?: number; height?: number; top?: boolean; anchor?: boolean; children: ReactNode;
}) {
  const opener = useContext(Opener);
  // 내용은 항상 마운트해 두고(자동 생성 이벤트 수신), 열 때만 새 창으로 옮깁니다.
  const [host] = useState(() => { const el = Object.assign(document.createElement('div'), { className: 'tp-win' }); translate(el); return el; });
  const slot = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<Window | null>(null);
  const [fallback, setFallback] = useState(false);
  const [pos, setPos] = useState({ x: 80, y: 70 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  // ↗ 버튼: 화면 안에 떠 있는 창을 독립 새 창으로 꺼냅니다. 누를 때마다 값이 늘어 팝업 차단 후에도 다시 시도됩니다.
  const [pop, setPop] = useState(0);
  const floating = top && !pop;
  useEffect(() => { if (!open) setPop(0); }, [open]);
  const close = useRef(onClose); close.current = onClose;
  const report = useRef(onWindow); report.current = onWindow;

  useEffect(() => {
    if (!open) return;
    let w: Window | null = null;
    let poll = 0;
    let watch: MutationObserver | undefined;
    const start = window.setTimeout(() => {
      const from = opener && !opener.closed ? opener : window;
      // top: 새 창 대신 화면 최상단 층에 띄워 뒤로 숨지 않게 한다
w = floating ? null : from.open('', `tp-float-${++seq}`, `popup,width=${width},height=${height},left=${from.screenX + 120},top=${from.screenY + 90}`);
      if (!w) { setFallback(true); report.current?.(window); return; }
      const d = w.document;
      mirror(d);
      d.body.appendChild(d.adoptNode(host));
      watch = new MutationObserver(() => mirror(d));
      watch.observe(document.head, { childList: true, subtree: true, characterData: true });
      watch.observe(document.documentElement, { attributes: true });
      poll = window.setInterval(() => { if (w!.closed) close.current(); }, 300);
      setWin(w); report.current?.(w); w.focus();
    }, 0);
    const bye = () => w?.close();
    window.addEventListener('pagehide', bye);
    return () => {
      clearTimeout(start); clearInterval(poll); watch?.disconnect();
      window.removeEventListener('pagehide', bye);
      document.adoptNode(host); host.remove(); w?.close();
      setWin(null); setFallback(false); report.current?.(null);
    };
  }, [open, host, width, height, opener, floating, pop]);

  useEffect(() => { if (win) win.document.title = `ToonPro · ${title}`; }, [win, title]);
  useEffect(() => { if (fallback) slot.current?.appendChild(host); if (top) slot.current?.closest<HTMLElement>('[role=dialog]')?.focus(); }, [fallback, host]);

  return <>
    <Opener.Provider value={win}>{createPortal(children, host)}</Opener.Provider>
    {fallback && createPortal(<div role="dialog" aria-label={title} className="tp-glass tp-float" tabIndex={-1} style={{ left: pos.x, top: pos.y, width, ...(top && { zIndex: 2147483000, maxHeight: '90vh', overflow: 'auto' }), ...(anchor && { left: 'auto', top: 48, right: 16, maxHeight: 'calc(100vh - 64px)' }) }}>
      <header
        onPointerDown={(e) => { if (anchor) return; drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (d) setPos({ x: e.clientX - d.x, y: Math.max(0, e.clientY - d.y) }); }}
        onPointerUp={() => { drag.current = null; }}>
        <b>{title}</b><span style={{ display: 'flex', gap: 4 }} onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" title="새 창으로 꺼내기" aria-label="새 창으로 꺼내기" onClick={() => setPop((n) => n + 1)}>↗</button>
          <button type="button" aria-label="닫기" onClick={onClose}>✕</button>
        </span>
      </header>
      <div ref={slot} />
    </div>, document.body)}
  </>;
}
