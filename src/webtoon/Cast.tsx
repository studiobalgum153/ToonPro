// 작품의 [캐릭터 1·2·3] 슬롯과 컷별 등장인물. 슬롯을 바꾸면 그 슬롯을 쓰는 모든 컷에 반영됩니다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { FloatWindow } from './FloatWindow';
import { useSaved } from './Shell';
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

export type Voice = { preset: string; pitch: number; speed: number; sample?: string };
export const PRESET: Record<string, number> = { 소년: 1.3, '청년 남성': 0.85, '중후한 중년': 0.65, 소녀: 1.45, '차분한 성인 여성': 1.1, 노년: 0.75 };
// [음높이 배율, 속도 배율, 음량]
export const EMOTION: Record<string, [number, number, number]> = { 기본: [1, 1, 90], 화남: [1.08, 1.15, 100], 슬픔: [0.9, 0.8, 75], 다급함: [1.1, 1.4, 100], 속삭임: [0.95, 0.9, 35] };
const DEF: Voice = { preset: '청년 남성', pitch: 0.85, speed: 1 };
export type Line = { id: string; who: string; text: string; cutId: string };
export type Clip = Line & { url: string; blob: Blob; sec: number };

let clips: Clip[] = [];
const subs = new Set<() => void>();
export const useClips = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => clips, () => clips);

/** 말풍선의 화자를 먼저 쓰고, 말풍선이 없으면 대본의 ‘이름: 대사’ 줄을 씁니다. */
export function scriptLines(cuts: Cut[], story = ''): Line[] {
  const out = cuts.flatMap((c) => c.bubbles.filter((b) => b.text.trim()).map((b) => ({ id: b.id, who: b.who.trim(), text: b.text, cutId: c.id })));
  if (out.length) return out;
  return story.split('\n').flatMap((l, i) => { const m = l.match(/^\s*([^:：]{1,20})[:：]\s*(.+)$/); return m ? [{ id: `s${i}`, who: m[1]!.trim(), text: m[2]!, cutId: cuts[0]?.id ?? '' }] : []; });
}

async function synth(text: string, v: Voice, emotion: string) {
  const [p, r, volume] = EMOTION[emotion]!;
  for (const port of [9880, 7851]) {
    const res = await fetch(`http://127.0.0.1:${port}/tts`, { method: 'POST', body: JSON.stringify({ text, pitch: v.pitch * p, speed: v.speed * r, volume }) }).catch(() => null);
    if (res?.ok) return res.blob();
  }
  throw new Error('사운드 엔진에 연결하지 못했습니다. ToonPro(또는 연결 도우미)를 켜 주세요.');
}
function preview(text: string, v: Voice) {
  if (!('speechSynthesis' in window)) return void toast.error('음성 읽기를 지원하지 않는 환경입니다.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.pitch = v.pitch; u.rate = v.speed;
  speechSynthesis.speak(u);
}

/** 대사를 음성으로 바꿔 성우 대사 트랙에 올립니다. */
export async function dub(lines: Line[], voices: Record<string, Voice>, emotion: Record<string, string> = {}, step?: (i: number) => void) {
  const made: Clip[] = [];
  for (const [i, l] of lines.entries()) {
    step?.(i);
    const blob = await synth(l.text, voices[l.who || '화자'] ?? DEF, emotion[l.id] ?? '기본');
    const ac = new AudioContext(); const sec = (await ac.decodeAudioData(await blob.arrayBuffer())).duration; void ac.close();
    made.push({ ...l, blob, sec, url: URL.createObjectURL(blob) });
  }
  clips.forEach((c) => URL.revokeObjectURL(c.url)); clips = made; subs.forEach((f) => f());
  return made;
}

export function VoiceCasting() {
  const s = useStudio();
  const chars = useCharacters(s.doc.title);
  const [open, setOpen] = useState(false);
  const [voices, setVoices] = useSaved<Record<string, Voice>>(`tp.voice.${s.doc.title}`, {});
  const [emotion, setEmotion] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const lines = scriptLines(s.scene?.cuts ?? [], s.doc.story);
  const names = [...new Set([...chars.map((c) => c.name), ...lines.map((l) => l.who || '화자')])];
  const set = (n: string, patch: Partial<Voice>) => setVoices({ ...voices, [n]: { ...DEF, ...voices[n], ...patch } });
  const attach = (n: string, f?: File) => {
    if (!f) return;
    if (!/\.(wav|mp3)$/i.test(f.name) || f.size > 1_000_000) return void toast.error('1MB 이하의 .wav/.mp3 파일만 연결할 수 있습니다.');
    const r = new FileReader(); r.onload = () => set(n, { sample: r.result as string }); r.readAsDataURL(f);
  };
  const convert = async () => {
    setBusy(true);
    try {
      const made = await dub(lines, voices, emotion);
      toast.success(`${made.length}개 대사를 성우 대사 트랙에 배치했습니다.`);
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  return <>
    <button className="tp-chip" onClick={() => setOpen(true)}>🎙️ 캐릭터 성우 캐스팅</button>
    <FloatWindow open={open} title="캐릭터 성우 캐스팅" onClose={() => setOpen(false)}>
      <div className="tp-modal">
        {names.map((n) => { const v = voices[n] ?? DEF; return <fieldset key={n} className={box + ' space-y-1'} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); attach(n, e.dataTransfer.files[0]); }}>
          <legend><b>{n}</b></legend>
          <div className="flex flex-wrap gap-1">{Object.keys(PRESET).map((p) => <button key={p} className={'tp-chip ' + (v.preset === p ? 'on' : '')} onClick={() => set(n, { preset: p, pitch: PRESET[p]! })}>{p}</button>)}</div>
          <label>높낮이 {v.pitch.toFixed(2)}<input type="range" min="0.5" max="1.8" step="0.05" value={v.pitch} onChange={(e) => set(n, { pitch: +e.target.value })} /></label>
          <label>속도 {v.speed.toFixed(2)}<input type="range" min="0.5" max="1.8" step="0.05" value={v.speed} onChange={(e) => set(n, { speed: +e.target.value })} /></label>
          <button className="tp-chip" onClick={() => preview(`안녕, 나는 ${n}이야.`, v)}>미리듣기 ▶</button>
          <label>음성 샘플(.wav/.mp3 끌어놓기)<input type="file" accept=".wav,.mp3" onChange={(e) => attach(n, e.target.files?.[0])} /></label>
          {v.sample && <audio src={v.sample} controls />}
        </fieldset>; })}
        {lines.map((l) => <div key={l.id} className={box}>{l.who || '화자'}: {l.text}<div className="flex flex-wrap gap-1">{Object.keys(EMOTION).map((m) => <button key={m} className={'tp-chip ' + ((emotion[l.id] ?? '기본') === m ? 'on' : '')} onClick={() => setEmotion({ ...emotion, [l.id]: m })}>{m}</button>)}</div></div>)}
        <button className="tp-chip on" disabled={busy || !lines.length} onClick={() => void convert()}>{busy ? '변환 중…' : '전체 컷 대사 일괄 음성 변환'}</button>
      </div>
    </FloatWindow>
  </>;
}

export function VoiceTrack() {
  const list = useClips();
  return <div className="flex gap-1 overflow-x-auto"><b>성우 대사</b>{list.length ? list.map((c) => <button key={c.id} className="tp-chip" style={{ flex: 'none', width: Math.max(70, c.sec * 40) }} title={c.text} onClick={() => void new Audio(c.url).play()}>{c.who || '화자'} {c.sec.toFixed(1)}초</button>) : <small>아직 없음</small>}</div>;
}
