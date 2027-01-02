// 시작 화면: 로고 애니메이션(2초) 뒤 사라지며, 누르면 바로 건너뜁니다.
import { useEffect, useState } from 'react';
import { ToonProSplashLogo } from './ToonProSplashLogo';

const CSS = `
.splash{position:fixed;inset:0;z-index:100;display:grid;place-content:center;justify-items:center;gap:22px;background:#37363b;cursor:pointer;animation:sp-out .4s 2.4s ease forwards}
.splash small{font-size:11px;letter-spacing:5px;color:#b8b4c4;opacity:0;animation:sp-up .5s 1.4s ease forwards}
.splash .sign{position:absolute;bottom:calc(28px + env(safe-area-inset-bottom,0px));left:0;right:0;text-align:center;font:italic 15px Georgia,'Times New Roman',serif;letter-spacing:1px;color:#a99fd0}
@keyframes sp-up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes sp-out{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){.splash small{animation:none;opacity:1}}
`;

export function Splash() {
  const [show, setShow] = useState(true);
  // 시작 화면이 끝나면 홈 로고가 처음부터 다시 그려지도록 알립니다.
  useEffect(() => { if (!show) dispatchEvent(new Event('tp-splash-done')); }, [show]);
  useEffect(() => { const t = setTimeout(() => setShow(false), 2900); return () => clearTimeout(t); }, []);
  if (!show) return null;
  return <div className="splash" role="presentation" onClick={() => setShow(false)}>
    <style>{CSS}</style>
    <ToonProSplashLogo />
    <small>PREMIUM WEBTOON STUDIO</small>
    <span className="sign">© 2026 StudioBalgum</span>
  </div>;
}
