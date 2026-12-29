import { useEffect, useState } from 'react';

const THEMES = { dark: ['어두운색', ['dark']], mid: ['중간색', ['dark', 'theme-mid']], light: ['밝은색', []], color: ['컬러풀', ['theme-color']] } as const;
type Theme = keyof typeof THEMES;

export function ThemeButton() {
  const [theme, setTheme] = useState<Theme>(() => {
    try { const v = localStorage.getItem('theme'); return v && v in THEMES ? (v as Theme) : 'dark'; } catch { return 'dark'; }
  });
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-mid', 'theme-color');
    root.classList.add(...THEMES[theme][1]);
    try { localStorage.setItem('theme', theme); } catch { /* 저장 불가 환경 */ }
  }, [theme]);
  return <select className="theme-select" aria-label="화면 테마" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
    {Object.entries(THEMES).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
  </select>;
}
