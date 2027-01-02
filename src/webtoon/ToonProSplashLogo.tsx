// 시작 화면 로고: 0~1.4초 펜촉이 테두리를 그리고 N자리에 안착, 1.4~2.0초 눈동자 움직임
const CSS = `
/* 테두리와 펜촉은 같은 시점·linear 속도를 써서 선이 펜촉 끝을 따라갑니다. (테두리 길이 662) */
@keyframes tpl-border{0%,16%{stroke-dashoffset:662;opacity:0}16.5%{opacity:1}28%{stroke-dashoffset:511}37%{stroke-dashoffset:406}48%{stroke-dashoffset:181}55%{stroke-dashoffset:76}62%,100%{stroke-dashoffset:0;opacity:1}}
@keyframes tpl-nib{
0%{transform:translate(0,0) rotate(0);opacity:0}
8%{transform:translate(0,0) rotate(0);opacity:1}
16%{transform:translate(15px,7px) rotate(-14deg)}
28%{transform:translate(-137px,7px) rotate(-10deg)}
37%{transform:translate(-137px,-101px) rotate(8deg)}
48%{transform:translate(91px,-101px) rotate(14deg)}
55%{transform:translate(91px,7px) rotate(4deg)}
62%{transform:translate(15px,7px) rotate(4deg)}
70%,100%{transform:translate(0,0) rotate(0);opacity:1}}
@keyframes tpl-eye{0%,70%{transform:translateX(0)}78%{transform:translateX(-6px)}88%{transform:translateX(5px)}95%{transform:translateX(-2px)}100%{transform:translateX(1px)}}
.tpl-border{stroke-dasharray:662;stroke-dashoffset:662;animation:tpl-border 2s linear forwards}
.tpl-nib{transform-origin:143px 107px;filter:drop-shadow(0 0 5px rgba(126,113,177,.7));animation:tpl-nib 2s linear forwards}
.tpl-pupils{animation:tpl-eye 2s cubic-bezier(.34,1.56,.64,1) forwards}
@media (prefers-reduced-motion:reduce){.tpl-border,.tpl-nib,.tpl-pupils{animation:none;stroke-dashoffset:0}}
`;

export function ToonProSplashLogo() {
  return (
    <svg width="300" height="150" viewBox="0 0 240 120" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ToonPro" style={{ maxWidth: '80vw', height: 'auto', overflow: 'visible', userSelect: 'none' }}>
      <style>{CSS}</style>
      <g stroke="#7E71B1" strokeLinecap="round" strokeLinejoin="round">
        {/* T 칸막이와 우측 PRO 블록 */}
        <path d="M6 36H176M48 36V114M176 6V114M176 39H234" strokeWidth="7" />
        <path d="M194 22H216" strokeWidth="6" />
        <path d="M194 39V114M208 114V56H234" strokeWidth="6.5" />
        <rect x="215" y="72" width="11" height="26" rx="2" strokeWidth="5" />
        {/* 눈 */}
        <ellipse cx="81" cy="75" rx="17" ry="23" fill="#FFFFFF" strokeWidth="5.5" />
        <ellipse cx="121" cy="75" rx="17" ry="23" fill="#FFFFFF" strokeWidth="5.5" />
      </g>
      <g className="tpl-pupils" fill="#1E1E22">
        <ellipse cx="81" cy="75" rx="10" ry="13.5" />
        <ellipse cx="121" cy="75" rx="10" ry="13.5" />
      </g>
      <path className="tpl-border" d="M158 114H12A6 6 0 0 1 6 108V12A6 6 0 0 1 12 6H228A6 6 0 0 1 234 12V108A6 6 0 0 1 228 114H158" stroke="#7E71B1" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <g className="tpl-nib">
        <path d="M150 49L169 56L158 95L143 107L139 89Z" fill="#3A3A3D" stroke="#7E71B1" strokeWidth="6" strokeLinejoin="round" />
        <circle cx="155" cy="72" r="3.4" fill="#7E71B1" />
      </g>
    </svg>
  );
}
