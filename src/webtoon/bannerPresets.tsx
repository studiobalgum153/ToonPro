// 이미지 없이 그리는 기본 브랜드 배너 3종 (문구는 supabase/control_room_v7.sql과 같게 유지)
export const DEFAULT_BANNERS = [
  { preset: 'toonpro', image: '', link: '', title: '상상을 현실로 그리는 AI 웹툰·애니메이션 스튜디오, ToonPro', sub: '작가 화풍 AI 학습부터 100장 무인 일괄 마감·모션 전이까지 완벽한 창작 파트너' },
  { preset: 'balgum', image: '', link: '', title: '창작과 현장의 내일을 밝히는 소프트웨어, 스튜디오 밝음 (Studio Balgum)', sub: '누구나 쉽고 강력하게 쓰는 차세대 AI·업무 자동화 솔루션을 만듭니다' },
  { preset: 'scrap', image: '', link: '', title: '자원순환·고물상 스마트 계근 통합 솔루션, ScrapPro', sub: '음성 자동 입력, 차량 계근, 모바일·관제실 실시간 연동까지 현장에 딱 맞춘 스마트 시스템' },
];
const ART: Record<string, { badge: string; color: string; d: string }> = {
  // 펜촉과 벡터 곡선
  toonpro: { badge: 'STUDIO EDITION', color: '#5ef2ff', d: 'M50 10 72 48 58 78H42L28 48ZM50 10V46M50 46a6 6 0 1 0 .1 0M38 88h24M8 70C18 30 30 20 40 16M92 30C88 62 80 74 66 84M4 66h8v8H4zM88 24h8v8h-8z' },
  balgum: { badge: 'OFFICIAL BRAND', color: '#ffe9b0', d: '' },
  // 계근대와 차트
  scrap: { badge: 'SMART ERP', color: '#4ee6a8', d: 'M8 82h84M16 82v8M84 82v8M18 74V54h12v20M40 74V40h12v34M62 74V24h12v50M16 40 36 22l14 8 30-22M68 8h12v12' },
};
export function PresetArt({ preset }: { preset: string }) {
  const a = ART[preset];
  if (!a) return null;
  if (preset === 'balgum') return <>
    <em className="badge">{a.badge}</em>
    <svg viewBox="0 0 100 100" aria-hidden strokeLinejoin="round" stroke="#fff3d6aa" strokeWidth="1">
      <defs><linearGradient id="tp-glass-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff6dd" stopOpacity=".85" /><stop offset="1" stopColor="#c9962c" stopOpacity=".25" /></linearGradient></defs>
      <path d="M46 22 78 38 46 54 14 38Z" fill="url(#tp-glass-a)" />
      <path d="M14 38 46 54V90L14 74Z" fill="#d9b56a" fillOpacity=".28" />
      <path d="M46 54 78 38V74L46 90Z" fill="#8a6428" fillOpacity=".42" />
      <path d="M82 4Q84 18 98 20Q84 22 82 36Q80 22 66 20Q80 18 82 4ZM14 10Q15 17 22 18Q15 19 14 26Q13 19 6 18Q13 17 14 10Z" fill="#ffe9b0" />
    </svg>
  </>;
  return <>
    <em className="badge">{a.badge}</em>
    <svg viewBox="0 0 100 100" aria-hidden fill="none" stroke={a.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={a.d} /></svg>
  </>;
}
