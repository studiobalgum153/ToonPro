export function ToonProSplashLogo() {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 select-none">
      <svg width="112" height="56" viewBox="0 0 240 120" fill="none" xmlns="http://w3.org" style={{ overflow: 'visible' }}>
        <style>{`
          /* 테두리 전체 길이 680px 기준: 선이 그려지는 속도와 펜촉 이동 좌표를 100% 일치시킴 */
          @keyframes drawBorder {
            0%, 10% { stroke-dashoffset: 680; }
            22% { stroke-dashoffset: 522; }
            31% { stroke-dashoffset: 414; }
            48% { stroke-dashoffset: 186; }
            57% { stroke-dashoffset: 78; }
            62%, 100% { stroke-dashoffset: 0; }
          }
          /* 펜촉 끝점(149, 110)이 정확히 선의 끝부분(164,114 -> 6,114 -> 6,6 -> 234,6 -> 234,114 -> 164,114)을 따라 이동 */
          @keyframes nibSequence {
            0% { transform: translate(0px, 0px) rotate(0deg); opacity: 0; filter: none; }
            8% { transform: translate(0px, 0px) rotate(0deg); opacity: 1; filter: drop-shadow(0 0 6px rgba(126, 113, 177, 0.85)); }
            10% { transform: translate(15px, 4px) rotate(-10deg); }
            22% { transform: translate(-143px, 4px) rotate(-10deg); }
            31% { transform: translate(-143px, -104px) rotate(6deg); }
            48% { transform: translate(85px, -104px) rotate(12deg); }
            57% { transform: translate(85px, 4px) rotate(4deg); }
            62% { transform: translate(15px, 4px) rotate(0deg); }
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
            animation: drawBorder 2.0s linear forwards;
          }
          .tp-nib {
            transform-origin: 149px 110px;
            animation: nibSequence 2.0s linear forwards;
          }
          .tp-pupils {
            animation: eyeScan 2.0s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
          }
        `}</style>

        {/* 1. 내부 T 칸막이 */}
        <line x1="6" y1="36" x2="176" y2="36" stroke="#7E71B1" strokeWidth="7" strokeLinecap="round" />
        <line x1="48" y1="36" x2="48" y2="114" stroke="#7E71B1" strokeWidth="7" strokeLinecap="round" />
        <line x1="176" y1="6" x2="176" y2="114" stroke="#7E71B1" strokeWidth="7" strokeLinecap="round" />

        {/* 2. 우측 PRO 기하학 블록 (작가님 초록색 도면과 100% 동일한 P - r - o) */}
        {/* P 상단 둥근 고리 안쪽 가로 구멍 */}
        <line x1="191" y1="21" x2="219" y2="21" stroke="#7E71B1" strokeWidth="5.5" strokeLinecap="round" />
        {/* P 머리 아래 가로 분리선 (P 왼쪽 기둥은 열려 있음) */}
        <line x1="191" y1="37" x2="234" y2="37" stroke="#7E71B1" strokeWidth="6" strokeLinecap="round" />
        {/* P 왼쪽 수직 기둥 */}
        <line x1="191" y1="37" x2="191" y2="114" stroke="#7E71B1" strokeWidth="6" strokeLinecap="round" />

        {/* r 획 */}
        <path d="M 203 114 V 51 H 234" stroke="#7E71B1" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* o 획: 위쪽 가로선(y=65) + 왼쪽 세로선(x=214) + 안쪽 세로 구멍 막대(x=223) */}
        <path d="M 214 114 V 65 H 234" stroke="#7E71B1" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="224" y1="79" x2="224" y2="99" stroke="#7E71B1" strokeWidth="4.5" strokeLinecap="round" />

        {/* 3. 빛(하이라이트) 없는 순수 단색 검은 눈동자 (OO) */}
        <ellipse cx="81" cy="75" rx="17" ry="23" fill="#FFFFFF" stroke="#7E71B1" strokeWidth="5.5" />
        <ellipse cx="121" cy="75" rx="17" ry="23" fill="#FFFFFF" stroke="#7E71B1" strokeWidth="5.5" />
        <g className="tp-pupils">
          <ellipse cx="81" cy="75" rx="10" ry="13.5" fill="#1E1E22" />
          <ellipse cx="121" cy="75" rx="10" ry="13.5" fill="#1E1E22" />
        </g>

        {/* 4. 펜촉 끝점을 따라 100% 일치하여 그려지는 외곽 사각 테두리 */}
        <path
          className="tp-border"
          d="M 164 114 H 12 A 6 6 0 0 1 6 108 V 12 A 6 6 0 0 1 12 6 H 228 A 6 6 0 0 1 234 12 V 108 A 6 6 0 0 1 228 114 H 164"
          stroke="#7E71B1"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 5. 우측 세로 기둥(x=176)과 바닥(y=114)에 밀착된 펜촉 (N) */}
        <g className="tp-nib">
          <path
            d="M 156 52 L 176 59 L 164 98 L 149 110 L 145 92 Z"
            fill="#37363B"
            stroke="#7E71B1"
            strokeWidth="6"
            strokeLinejoin="round"
          />
          <line x1="161" y1="76" x2="150" y2="108" stroke="#7E71B1" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="161" cy="74" r="3.2" fill="#7E71B1" />
        </g>
      </svg>
      <span style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.5px', color: '#FFFFFF', lineHeight: 1.1 }}>
        ToonPro
      </span>
    </div>
  );
}
