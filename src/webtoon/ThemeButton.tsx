import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './themes.css';

// [id, 이름, 밝기, 칩 배경, 칩 강조색]
const GROUPS = [
  ['기본 톤', [['midnight', '딥 미드나잇', 'dark', '#12141c', '#5b8cff'], ['gray', '스튜디오 그레이', 'dark', '#4a4a4a', '#d0d0d0'], ['studio', '미드나잇 스튜디오', 'dark', '#252526', '#1473e6'], ['slate', '잉크 슬레이트', 'dark', '#2a2d32', '#35c9e0'], ['daylight', '퓨어 데이라이트', 'light', '#ffffff', '#1d6fe0']]],
  ['모던 OS', [['cupertino', '쿠퍼티노 글래스', 'light', '#e4e6eb', '#007aff'], ['oneui', '원 UI 네오', 'light', '#f1f3f8', '#3e6df5']]],
  ['컬러·파스텔', [['mint', '민트 브리즈', 'light', '#e6f7f1', '#0f8a6c'], ['pastel', '소프트 파스텔', 'light', '#f6eefb', '#8a5cc2'], ['pop', '팝 스튜디오', 'light', '#fff6d6', '#d6246e']]],
  ['만화 특화', [['comic', '클래식 코믹 페이퍼', 'light', '#f3ead5', '#151311'], ['cyber', '사이버 잉크', 'dark', '#0a1030', '#22e0ff']]],
] as const;
const ALL = GROUPS.flatMap((g) => [...g[1]]);
const OLD: Record<string, string> = { dark: 'midnight', mid: 'gray', light: 'daylight', color: 'cyber', photoshop: 'studio', clipstudio: 'slate' };
const saved = () => {
  try { const v = localStorage.getItem('theme') ?? ''; return ALL.some((t) => t[0] === v) ? v : OLD[v] ?? 'midnight'; } catch { return 'midnight'; }
};
const Chip = ({ bg, dot }: { bg: string; dot: string }) => <i aria-hidden className="theme-chip" style={{ background: `linear-gradient(135deg, ${bg} 50%, ${dot} 50%)` }} />;

export function ThemeButton() {
  const [theme, setTheme] = useState<string>(saved);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const now = ALL.find((t) => t[0] === theme) ?? ALL[0]!;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-mid', 'theme-color');
    root.classList.toggle('dark', now[2] === 'dark');
    root.setAttribute('data-tp-theme', now[0]);
    try { localStorage.setItem('theme', now[0]); } catch { /* 저장 불가 환경 */ }
  }, [now]);
  useEffect(() => {
    const close = (e: Event) => { const n = e.target as Node; if (!box.current?.contains(n) && !menu.current?.contains(n)) setOpen(false); };
    const show = () => setOpen(true); // 시작 메뉴의 [테마 변경]
    addEventListener('pointerdown', close);
    addEventListener('tp-theme-open', show);
    return () => { removeEventListener('pointerdown', close); removeEventListener('tp-theme-open', show); };
  }, []);
  return <div ref={box} className="theme-pick" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
    <button type="button" className="theme-select" aria-label="화면 테마" aria-expanded={open} onClick={() => setOpen(!open)}><Chip bg={now[3]} dot={now[4]} />{now[1]} ▾</button>
    {open && createPortal(<div ref={menu} className="theme-list theme-pick" style={{ top: (box.current?.getBoundingClientRect().bottom ?? 0) + 4, right: Math.max(8, innerWidth - (box.current?.getBoundingClientRect().right ?? innerWidth)) }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>{GROUPS.map(([group, items]) => <div key={group} role="group" aria-label={group}>
      <small>{group}</small>
      {items.map((t) => <button type="button" key={t[0]} aria-pressed={t[0] === theme} onClick={() => { setTheme(t[0]); setOpen(false); }}><Chip bg={t[3]} dot={t[4]} />{t[1]}</button>)}
    </div>)}</div>, document.body)}
  </div>;
}
