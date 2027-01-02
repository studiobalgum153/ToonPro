// 시작 화면: 약 2초 뒤 사라지며, 누르면 바로 건너뜁니다.
import { useEffect, useState } from 'react';

const CSS = `
.splash{position:fixed;inset:0;z-index:100;display:grid;place-content:center;justify-items:center;gap:18px;background:radial-gradient(circle at 50% 40%,#262c40,#0f1118 70%);cursor:pointer;animation:sp-out .5s 1.9s ease forwards}
.splash path{stroke:#e6c77e;stroke-width:1.5;fill:#d9b86c;fill-opacity:0;stroke-dasharray:220;stroke-dashoffset:220;animation:sp-draw .9s ease forwards,sp-fill .5s .7s ease forwards;filter:drop-shadow(0 0 8px #d9b86c66)}
.splash b{font:700 40px Georgia,'Times New Roman',serif;color:#f4ecda;letter-spacing:1px;opacity:0;animation:sp-up .6s .8s ease forwards}
.splash b em{font-style:normal;color:#d9b86c}
.splash small{font-size:11px;letter-spacing:5px;color:#b9b1a0;opacity:0;animation:sp-up .6s 1.05s ease forwards}
.splash .sign{position:absolute;bottom:calc(28px + env(safe-area-inset-bottom,0px));left:0;right:0;text-align:center;font:italic 15px Georgia,'Times New Roman',serif;letter-spacing:1px;color:#d9b86c}
@keyframes sp-draw{to{stroke-dashoffset:0}}
@keyframes sp-fill{to{fill-opacity:1}}
@keyframes sp-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes sp-out{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){.splash path,.splash b,.splash small{animation:none;opacity:1;fill-opacity:1;stroke-dashoffset:0}}
`;

export function Splash() {
  const [show, setShow] = useState(true);
  useEffect(() => { const t = setTimeout(() => setShow(false), 2400); return () => clearTimeout(t); }, []);
  // 시작 화면이 끝나면 홈 로고가 처음부터 다시 그려지도록 알립니다.
  useEffect(() => { if (!show) dispatchEvent(new Event('tp-splash-done')); }, [show]);
  if (!show) return null;
  return <div className="splash" role="presentation" onClick={() => setShow(false)}>
    <style>{CSS}</style>
    <svg width="96" height="96" viewBox="0 0 64 64" aria-hidden="true"><path d="M13 16h38v9H36v26l-4 6-4-6V25H13z" /></svg>
    <b>Toon<em>Pro</em></b>
    <small>PREMIUM WEBTOON STUDIO</small>
    <span className="sign">© 2026 StudioBalgum</span>
  </div>;
}
