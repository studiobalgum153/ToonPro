export function ToonProSplashLogo() {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 select-none">
      <svg width="112" height="56" viewBox="0 0 240 120" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ overflow: 'visible' }}>
        <style>{`
          @keyframes drawBorder {
            0%, 8% { stroke-dashoffset: 680; }
            55% { stroke-dashoffset: 0; }
            100% { stroke-dashoffset: 0; }
          }
          @keyframes nibSequence {
            0% { transform: translate(0px, 0px) rotate(0deg); opacity: 0; filter: none; }
            8% { transform: translate(0px, 0px) rotate(0deg); opacity: 1; filter: drop-shadow(0 0 6px rgba(212, 180, 117, 0.85)); }
            16% { transform: translate(15px, 4px) rotate(-14deg); }
            28% { transform: translate(-143px, 4px) rotate(-10deg); }
            37% { transform: translate(-143px, -104px) rotate(8deg); }
            48% { transform: translate(85px, -104px) rotate(14deg); }
            55% { transform: translate(85px, 4px) rotate(4deg); }
            65% { transform: translate(4px, -4px) rotate(4deg); filter: drop-shadow(0 0 4px rgba(212, 180, 117, 0.5)); }
            70%, 100% { transform: translate(0px, 0px) rotate(0deg); opacity: 1; filter: none; }
          }
          @keyframes eyeScan {
            0%, 70% { transform: translateX(0px); }
            78% { transform: translateX(-6px); }
            88% { transform: translateX(5px); }
            95% { transform: translateX(-2px); }
            100% { transform: translateX(1px); }
          }
          .tp-border {
            stroke-dasharray: 680;
            stroke-dashoffset: 680;
            animation: drawBorder 2.0s cubic-bezier(0.35, 0, 0.25, 1) forwards;
          }
          .tp-nib {
            transform-origin: 149px 110px;
            animation: nibSequence 2.0s cubic-bezier(0.22, 1, 0.36, 1) forwards;
          }
          .tp-pupils {
            animation: eyeScan 2.0s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
          }
        `}</style>

        {/* 1. 내부 T 칸막이 */}
        <line x1="6" y1="36" x2="176" y2="36" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="7" strokeLinecap="round" />
        <line x1="48" y1="36" x2="48" y2="114" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="7" strokeLinecap="round" />
        <line x1="176" y1="6" x2="176" y2="114" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="7" strokeLinecap="round" />

        {/* 2. 우측 PRO 기하학 블록 */}
        <line x1="194" y1="22" x2="216" y2="22" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="6" strokeLinecap="round" />
        <line x1="194" y1="39" x2="234" y2="39" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="7" strokeLinecap="round" />
        <line x1="194" y1="39" x2="194" y2="114" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M 206 114 V 54 H 234" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="215" y="68" width="13" height="34" rx="2" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="4.5" />

        {/* 3. 빛(하이라이트) 없는 순수 단색 검은 눈동자 (OO) */}
        <ellipse cx="81" cy="75" rx="17" ry="23" fill="#FFFFFF" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="5.5" />
        <ellipse cx="121" cy="75" rx="17" ry="23" fill="#FFFFFF" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="5.5" />
        <g className="tp-pupils">
          <ellipse cx="81" cy="75" rx="10" ry="13.5" fill="#1E1E22" />
          <ellipse cx="121" cy="75" rx="10" ry="13.5" fill="#1E1E22" />
        </g>

        {/* 4. 펜촉 끝점을 따라 그려지는 외곽 사각 테두리 */}
        <path
          className="tp-border"
          d="M 164 114 H 12 A 6 6 0 0 1 6 108 V 12 A 6 6 0 0 1 12 6 H 228 A 6 6 0 0 1 234 12 V 108 A 6 6 0 0 1 228 114 H 164"
          style={{ stroke: 'var(--logo-gold)' }}
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 5. 우측 세로 기둥(x=176)과 바닥(y=114)에 밀착된 펜촉 (N) */}
        <g className="tp-nib">
          <path
            d="M 156 52 L 176 59 L 164 98 L 149 110 L 145 92 Z"
            style={{ fill: 'var(--logo-bg)', stroke: 'var(--logo-gold)' }}
            strokeWidth="6"
            strokeLinejoin="round"
          />
          <line x1="161" y1="76" x2="150" y2="108" style={{ stroke: 'var(--logo-gold)' }} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="161" cy="74" r="3.2" style={{ fill: 'var(--logo-gold)' }} />
        </g>
      </svg>
      <span style={{ fontSize: '26px', fontWeight: 700, letterSpacing: '-0.5px', color: 'var(--logo-ink)', lineHeight: 1.1 }}>
        Toon<span style={{ color: 'var(--logo-gold)' }}>Pro</span>
      </span>
    </div>
  );
}
