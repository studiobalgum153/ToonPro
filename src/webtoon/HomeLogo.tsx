import { useEffect, useState } from 'react';
import { ToonProSplashLogo } from './ToonProSplashLogo';

export function HomeLogo() {
  const [run, setRun] = useState(0);
  useEffect(() => {
    const replay = () => setRun((n) => n + 1);
    addEventListener('tp-splash-done', replay);
    return () => removeEventListener('tp-splash-done', replay);
  }, []);
  return (
    <button
      type="button"
      aria-label="ToonPro 로고 다시 재생"
      onClick={() => setRun((n) => n + 1)}
      style={{
        justifySelf: 'center',
        alignSelf: 'center',
        background: 'none',
        border: 0,
        padding: 0,
        cursor: 'pointer',
        opacity: run === 0 ? 0 : 1,
      }}
    >
      {run > 0 && <ToonProSplashLogo key={run} />}
    </button>
  );
}
