// 입력한 스토리를 그대로 나눕니다. 글을 지어내지 않습니다.
import { uid, type Bubble } from './types';

export function storyCuts(story: string) {
  const lines = story.split('\n').filter((l) => !/^\s*(#|-|분량)/.test(l)).join('\n');
  // 따옴표 안의 마침표에서는 자르지 않습니다.
  const parts = (lines.match(/(?:["“][^"”]*["”]|[^"“.!?。\n])+[.!?。]*|["“][^"”]*["”]/g) ?? []).map((x) => x.trim()).filter((x) => x.length > 1).slice(0, 30);
  return parts.map((text) => {
    const said = [...text.matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1]!);
    const note = text.replace(/["“][^"”]*["”]/g, '').replace(/\s+/g, ' ').trim();
    const shot = /표정|눈|얼굴|눈물/.test(text) ? '클로즈업' : said.length ? '바스트샷' : '풀샷';
    const bubbles: Bubble[] = said.map((t, i) => ({ id: uid('b'), who: '', text: t, x: i % 2 ? 560 : 240, y: 320 + i * 180, shape: 'normal' }));
    if (note.length > 1) bubbles.unshift({ id: uid('b'), who: '', text: note, x: 400, y: 100, shape: 'box' });
    return { text, shot, bubbles };
  });
}
