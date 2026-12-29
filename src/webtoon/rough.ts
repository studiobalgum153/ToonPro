// 콘티 러프 그림: 컷의 연출 메모·대사에서 자세와 배경을 골라 간단한 SVG로 그립니다.
import type { Cut } from './types';

export const POSES = ['서기', '걷기', '달리기', '앉기', '눕기', '손들기', '가리키기', '고개숙임', '뒷모습'] as const;
export const PLACES = ['옥상', '교실', '거리', '방', '숲', '바다', '하늘'] as const;

const POSE_WORDS: [string, RegExp][] = [['달리기', /달리|달려|뛰|뛴|도망|쫓/], ['눕기', /눕|누워|누운|쓰러|잠들|잠든|침대/], ['앉기', /앉/], ['뒷모습', /뒷모습|뒤돌|등을|내려다|바라보/], ['고개숙임', /고개를? ?(숙|떨)|울|눈물|좌절|한숨|슬/], ['손들기', /손을 ?(들|흔)|만세|환호|외친|소리/], ['가리키기', /가리|삿대/], ['걷기', /걷|걸어|걸음|향해|다가/]];
const PLACE_WORDS: [string, RegExp][] = [['옥상', /옥상|난간|도시/], ['교실', /교실|학교|칠판|수업/], ['거리', /거리|골목|길|시내|역/], ['방', /방|집|침대|창문|사무실/], ['숲', /숲|산|나무|공원/], ['바다', /바다|해변|파도|강/], ['하늘', /하늘|구름|비행/]];
const find = (list: [string, RegExp][], text: string) => list.find(([, re]) => re.test(text))?.[0];

// 100x150 화면, 발끝이 (0,0), 키 100 기준
const BODY: Record<string, { head: [number, number]; d: string }> = {
  서기: { head: [0, -89], d: 'M0-78V-42M-16-48L0-70L16-48M-12 0L0-42L12 0' },
  걷기: { head: [2, -89], d: 'M2-78L0-42M-14-52L1-70L18-56M-22 0L0-42L12-20L20 0' },
  달리기: { head: [16, -84], d: 'M11-74L-3-42M-18-66L-2-70L8-66L24-72M2-56L22-50M-30-14L-18-28L-3-42L18-30L14-4' },
  앉기: { head: [-6, -70], d: 'M-6-59L-6-28L18-28L18 0M-6-52L10-38M-16-28V0M-16-28H4' },
  눕기: { head: [-38, -12], d: 'M-27-11H10L40-4M10-11L38-18M-18-11L-6-2M-46 2H46' },
  손들기: { head: [0, -89], d: 'M0-78V-42M-18-100L0-70L18-100M-12 0L0-42L12 0' },
  가리키기: { head: [-4, -89], d: 'M-4-78V-42M-18-50L-4-70L34-74M-16 0L-4-42L8 0' },
  고개숙임: { head: [10, -78], d: 'M2-72L0-42M-8-46L2-66L14-46M-12 0L0-42L12 0' },
  뒷모습: { head: [0, -89], d: 'M-4-79L-15-72V-42H15V-72L4-79M-15-70L-22-46M15-70L22-46M-9-42L-11 0M9-42L11 0' },
};
const BACK: Record<string, string> = {
  옥상: 'M0 112H100M0 122H100M10 112V122M35 112V122M60 112V122M85 112V122M4 100V70H18V100M22 100V52H34V100M68 100V60H80V100M84 100V76H97V100',
  교실: 'M8 25H92V70H8ZM0 118H100M12 118V135M38 118V135M64 118V135M90 118V135M12 108H34M66 108H88',
  거리: 'M0 130L38 90H62L100 130M0 20L28 45V92M100 20L72 45V92M50 98V106M50 115V128',
  방: 'M14 0V105L0 130M14 105H100M58 25H90V65H58ZM74 25V65M58 45H90',
  숲: 'M14 125V75M14 30L0 80H28ZM86 125V60M86 15L70 70H100ZM0 125H100',
  바다: 'M0 80H100M5 95q6-6 12 0t12 0M55 108q6-6 12 0t12 0M20 125q6-6 12 0t12 0M76 45a9 9 0 1 0 .1 0',
  하늘: 'M10 40q4-14 18-8q12-10 18 4q12 2 6 10H14q-12-2-4-6M60 80q4-10 14-6q10-8 14 4q10 2 4 8H64q-10-2-4-6',
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function roughSvg(cut: Cut, sceneText = ''): string {
  const own = [cut.note, ...cut.bubbles.map((b) => b.text)].join(' ');
  const people = cut.figures ?? [];
  const place = cut.place || find(PLACE_WORDS, own) || find(PLACE_WORDS, sceneText);
  const shot = cut.shot ?? '';
  const zoom = /클로즈/.test(shot) ? 2.6 : /바스트/.test(shot) ? 1.8 : /풀|원경|전신/.test(shot) ? 0.8 : 1.1;
  const figures = people.map((f, i) => {
    const pose = BODY[f.pose ?? ''] ? f.pose! : find(POSE_WORDS, own) ?? '서기';
    const body = BODY[pose]!, x = people.length > 1 ? f.x * 100 : 50;
    const k = (f.size || 0.6) * 1.2 * zoom;
    // 확대 샷은 얼굴이 화면 안에 남도록 내립니다.
    const y = Math.max(135, 58 - body.head[1] * k);
    const flip = people.length > 1 && i % 2 ? -1 : 1;
    const face = pose === '뒷모습' ? '' : `<path d="M${body.head[0] + 2}${' ' + (body.head[1] - 1)}h.1M${body.head[0] + 7} ${body.head[1] - 1}h.1" stroke-width="2.5"/>`;
    return `<g transform="translate(${x} ${y}) scale(${k * flip} ${k})" fill="none" stroke-width="${1.4 / k}"><path d="${body.d}"/><circle cx="${body.head[0]}" cy="${body.head[1]}" r="11" fill="#fff"/>${face}</g><text x="${x}" y="146" text-anchor="middle" font-size="7" fill="#333" stroke="none">${esc(f.name)}</text>`;
  }).join('');
  return `<g stroke-linecap="round" stroke-linejoin="round">${place && BACK[place] ? `<path d="${BACK[place]}" fill="none" stroke="#aaa" stroke-width=".8"/>` : ''}<g stroke="#444" stroke-width="1.2">${figures}</g></g>`;
}

const RHYTHM = ['미디엄샷', '바스트샷', '풀샷', '미디엄샷', '클로즈업'];
const size = (shot: string) => (/클로즈/.test(shot) ? 4 : /바스트/.test(shot) ? 3 : /풀|원경|전신/.test(shot) ? 1 : 2);

/** 샷·카메라·시간이 비어 있으면 내용과 순서에 맞춰 강약을 줍니다. */
export function pace<T extends { angle: string; action: string; line: string; camera?: string; sec?: number }>(rows: T[]): T[] {
  let before = 0;
  return rows.map((r, i) => {
    const text = `${r.action} ${r.line}`;
    const action = /달리|달려|뛰|도망|쫓|싸|폭발|부딪/.test(text), feel = /눈물|울|놀|충격|표정|눈빛|속삭/.test(text);
    const angle = r.angle || (i === 0 || action ? '풀샷' : feel ? '클로즈업' : RHYTHM[i % RHYTHM.length]!);
    const now = size(angle);
    const camera = r.camera || (action ? '패닝' : before && now > before ? '줌인' : before && now < before ? '줌아웃' : '고정');
    const sec = r.sec || (action ? 1.5 : i === 0 ? 5 : feel ? 4 : Math.min(6, Math.max(2, Math.round(r.line.length / 8))));
    before = now;
    return { ...r, angle, camera, sec };
  });
}

/** 카메라 움직임 표시(화살표·속도선) */
export function cameraSvg(camera = ''): string {
  const corners = (from: number, to: number) => [[0, 0, 1, 1], [100, 0, -1, 1], [0, 150, 1, -1], [100, 150, -1, -1]].map(([x, y, dx, dy]) => `<path marker-end="url(#tip)" d="M${x! + dx! * from} ${y! + dy! * from}L${x! + dx! * to} ${y! + dy! * to}"/>`).join('');
  const d = camera === '줌인' ? corners(3, 17) : camera === '줌아웃' ? corners(17, 3) : camera === '패닝' ? '<path d="M4 30h22M2 40h30M6 50h18"/><path marker-end="url(#tip)" d="M30 10H72"/>' : '';
  return d && `<defs><marker id="tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L6 3L0 6z" fill="#c0392b"/></marker></defs><g stroke="#c0392b" stroke-width="1" fill="none">${d}</g>`;
}
