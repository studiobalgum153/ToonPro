export interface Preset { name: string; rule?: string; tags?: string; negative?: string }
export const TEXT_PRESETS: Preset[] = [
  { name: '로맨스 표준', rule: '기(만남·계기) 20%, 승(가까워짐) 35%, 전(오해·갈등) 30%, 결(설렘과 여운) 15%. 감정 변화 컷은 클로즈업.' },
  { name: '액션/판타지 정석', rule: '기(위기 제시) 15%, 승(대치) 30%, 전(충돌·반전) 40%, 결(결과와 다음 위협) 15%. 동작은 준비-타격-결과로 나눈다.' },
  { name: '스릴러/미스터리', rule: '기(이상 징후) 20%, 승(단서) 35%, 전(의심 반전) 30%, 결(새 의문) 15%. 정보는 한 컷에 하나씩.' },
  { name: '일상/개그', rule: '상황 25%, 전개 40%, 반전 웃음 25%, 여운 10%. 대사는 짧게, 리액션 컷을 둔다.' },
];
export const ART_PRESETS: Preset[] = [
  { name: '한국 웹툰 정통 채색', tags: 'korean webtoon style, clean lineart, (cel shading:1.2), vivid colors' },
  { name: '일본 출판 만화 흑백 펜선', tags: '(monochrome:1.3), manga, ink lineart, screentone', negative: 'color' },
  { name: '수채화 감성', tags: '(watercolor \\(medium\\):1.3), soft colors, gentle light', negative: 'hard shadows' },
  { name: '극화체 명암 강조', tags: 'gekiga, realistic proportions, (strong shadows:1.3), heavy ink', negative: 'chibi' },
];
export const TEXT_CHIPS: Record<string, string> = {
  '대사_2줄이내': '한 컷의 대사는 2개 이하, 각 30자 이내.', '독백_심리묘사': '인물의 속마음 독백을 narration에 쓴다.',
  '매화끝_절단신공': '마지막 컷은 긴장이 가장 높은 순간에서 끊는다.', '빠른_컷전환': '한 컷에는 행동 하나만 담는다.',
  '감정선_클로즈업위주': '감정 컷은 클로즈업을 우선한다.',
};
export const ART_CHIPS: Record<string, string> = {
  '굵고_거친_펜선': '(thick rough ink lines:1.3)', '깔끔한_벡터선화': '(clean vector lineart:1.3)', '역광_드라마틱조명': '(backlighting:1.3), dramatic lighting',
  '배경_단순화_인물집중': '(simple background:1.2), character focus', '수작업_스크린톤느낌': '(screentone:1.2), traditional media',
};
