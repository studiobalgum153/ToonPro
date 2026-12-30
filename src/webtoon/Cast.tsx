// 작품의 [캐릭터 1·2·3] 슬롯과 컷별 등장인물. 슬롯을 바꾸면 그 슬롯을 쓰는 모든 컷에 반영됩니다.
import { useEffect, useState } from 'react';
import { webTp } from './comfy';
import type { Item } from './Engine';
import { useStudio } from './store';
import type { Cut, Doc } from './types';

export const loadCharacters = async (work: string) => (await (window.tp ?? webTp).items(work)).filter((i) => i.kind === 'characters');
/** 연결하지 않은 슬롯은 등록한 순서대로 자동 연결합니다. */
export const slotIds = (doc: Doc, chars: Item[]) => Array.from({ length: Math.max(3, doc.cast?.length ?? 0, chars.length) }, (_, i) => doc.cast?.[i] ?? chars[i]?.id ?? '');
/** 작가가 정한 값이 없으면 컷의 인물·지문·대사에 나온 이름으로 고릅니다. */
export function cutSlots(cut: Cut, slots: string[], chars: Item[]): number[] {
  if (cut.cast) return cut.cast;
  const text = [...(cut.who ?? []), cut.note ?? '', ...cut.bubbles.map((b) => `${b.who} ${b.text}`)].join(' ');
  return slots.flatMap((id, i) => { const c = chars.find((x) => x.id === id); return c && text.includes(c.name) ? [i] : []; });
}

export function useCharacters(work: string) {
  const [chars, setChars] = useState<Item[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => loadCharacters(work).then((c) => { if (live) setChars(c); }, () => {});
    load();
    addEventListener('tp-sources', load);
    return () => { live = false; removeEventListener('tp-sources', load); };
  }, [work]);
  return chars;
}

const box = 'rounded-md border bg-card p-1 text-xs';

export function CastSlots() {
  const s = useStudio();
  const chars = useCharacters(s.doc.title);
  const slots = slotIds(s.doc, chars);
  return <div className="space-y-1 rounded-md border p-2">
    <b>캐릭터 슬롯</b>
    {slots.map((id, i) => <label key={i} className="flex items-center gap-2">
      {chars.find((c) => c.id === id)?.thumbs[0] ? <img src={chars.find((c) => c.id === id)!.thumbs[0]} alt="" className="size-8 rounded object-cover" /> : <span className="size-8 rounded border" />}
      <span className="w-16">캐릭터 {i + 1}</span>
      <select className={box + ' flex-1'} value={id} onChange={(e) => s.updateDoc('캐릭터 슬롯 연결', (d) => ({ ...d, cast: slotIds(d, chars).map((x, j) => (j === i ? e.target.value : x)) }))}>
        <option value="">연결 안 함</option>
        {chars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>)}
    {!chars.length && <p>‘작품 소스 → 캐릭터’에서 캐릭터 시트를 먼저 등록해 주세요.</p>}
    <label className="flex gap-2"><input type="checkbox" checked={s.doc.autoDraw !== false} onChange={(e) => s.updateDoc('오토 설정', (d) => ({ ...d, autoDraw: e.target.checked }))} />오토: 콘티 변환 후 자동으로 그리기</label>
  </div>;
}

export function CutCast({ cut }: { cut: Cut }) {
  const s = useStudio();
  const chars = useCharacters(s.doc.title);
  const slots = slotIds(s.doc, chars);
  const mine = cutSlots(cut, slots, chars);
  const label = (i: number) => `캐릭터 ${i + 1}${chars.find((c) => c.id === slots[i]) ? ` · ${chars.find((c) => c.id === slots[i])!.name}` : ''}`;
  const save = (cast: number[]) => s.updateDoc('컷 인물 변경', (d) => ({ ...d, scenes: d.scenes.map((sc) => ({ ...sc, cuts: sc.cuts.map((c) => (c.id === cut.id ? { ...c, cast } : c)) })) }));
  const free = slots.map((_, i) => i).filter((i) => !mine.includes(i));
  return <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
    {mine.map((n) => <select key={n} aria-label={`${label(n)} 바꾸기`} className={box + ' rounded-full border-primary'} value={n} onChange={(e) => save(e.target.value === 'x' ? mine.filter((m) => m !== n) : mine.map((m) => (m === n ? Number(e.target.value) : m)))}>
      <option value={n}>{label(n)}</option>
      {free.map((i) => <option key={i} value={i}>{label(i)}(으)로 교체</option>)}
      <option value="x">× 제외</option>
    </select>)}
    {free.length > 0 && <select aria-label="인물 추가" className={box + ' rounded-full'} value="" onChange={(e) => save([...mine, Number(e.target.value)])}>
      <option value="" disabled>+ 인물 추가</option>
      {free.map((i) => <option key={i} value={i}>{label(i)}</option>)}
    </select>}
  </div>;
}
