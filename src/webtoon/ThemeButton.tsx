import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function ThemeButton() {
  const [dark, setDark] = useState(() => { try { return localStorage.getItem('theme') !== 'light'; } catch { return true; } });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* 저장 불가 환경 */ }
  }, [dark]);
  return <button type="button" onClick={() => setDark(!dark)} aria-label={dark ? '라이트 모드로 전환' : '다크 모드로 전환'} className="p-2">{dark ? <Sun size={15} /> : <Moon size={15} />}</button>;
}
