// 시작 화면: 유려한 캘리그라피 T 필기체 로고가 그려진 뒤 사라지며, 누르면 바로 건너뜁니다.
import { useEffect, useState } from 'react';

const CSS = `
.splash{position:fixed;inset:0;z-index:100;display:grid;place-content:center;justify-items:center;gap:14px;background:#37363B;cursor:pointer;animation:sp-out .45s 2.2s ease forwards}
.splash svg{overflow:visible}
.splash .t-stroke{stroke-dasharray:420;stroke-dashoffset:420;animation:t-draw 1.15s cubic-bezier(.32,0,.18,1) forwards}
.splash .t-bar{stroke-dasharray:220;stroke-dashoffset:220;animation:t-draw .7s .35s cubic-bezier(.32,0,.18,1) forwards}
.splash .t-flourish{stroke-dasharray:180;stroke-dashoffset:180;animation:t-draw .6s .75s ease-out forwards}
.splash .brand{font:700 32px/1.1 'Pretendard',-apple-system,sans-serif;letter-spacing:-0.8px;color:#FFFFFF;opacity:0;animation:sp-up .55s .85s ease forwards}
.splash small{font-size:11px;letter-spacing:5px;color:#b8b4c4;opacity:0;animation:sp-up .5s 1.15s ease forwards}
.splash .sign{position:absolute;bottom:calc(28px + env(safe-area-inset-bottom,0px));left:0;right:0;text-align:center;font:italic 15px Georgia,'Times New Roman',serif;letter-spacing:1px;color:#a99fd0}
@keyframes t-draw{to{stroke-dashoffset:0}}
@keyframes sp-up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes sp-out{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){.splash .t-stroke,.splash .t-bar,.splash .t-flourish{animation:none;stroke-dashoffset:0}.splash .brand,.splash small{animation:none;opacity:1}}
`;

export function Splash() {
  const [show, setShow] = useState(true);

  // 시작 화면이 끝나면 홈 화면 로고가 바통을 이어받아 재생되도록 알립니다.
  useEffect(() => {
    if (!show) dispatchEvent(new Event('tp-splash-done'));
  }, [show]);

  useEffect(() => {
    const t = setTimeout(() => setShow(false), 2650);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  return (
    <div className="splash" role="presentation" onClick={() => setShow(false)}>
      <style>{CSS}</style>
      <svg width="116" height="116" viewBox="0 0 120 120" fill="none" xmlns="http://w3.org">
        <defs>
          <linearGradient id="tpCalliGrad" x1="15" y1="15" x2="105" y2="105" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B8ACE8" />
            <stop offset="55%" stopColor="#8677BC" />
            <stop offset="100%" stopColor="#65569E" />
          </linearGradient>
        </defs>
        {/* 캘리그라피 T 상단 유려한 곡선 획 */}
        <path
          className="t-bar"
          d="M 22 36 C 34 22, 56 24, 98 22 C 92 28, 86 31, 80 31"
          stroke="url(#tpCalliGrad)"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* 캘리그라피 T 중심 기둥 및 하단 붓끝 곡선 */}
        <path
          className="t-stroke"
          d="M 62 25 C 58 50, 54 76, 48 96 C 45 105, 36 107, 30 100 C 26 95, 31 87, 39 89"
          stroke="url(#tpCalliGrad)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* 펜촉 궤적 장식선 */}
        <path
          className="t-flourish"
          d="M 55 62 C 68 58, 82 57, 92 61"
          stroke="#9E90D2"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
      <div className="brand">ToonPro</div>
      <small>PREMIUM WEBTOON STUDIO</small>
      <span className="sign">© 2026 StudioBalgum</span>
    </div>
  );
}
