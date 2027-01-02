import { useEffect, useState } from 'react';
import { ART_CHIPS, ART_PRESETS, TEXT_CHIPS, TEXT_PRESETS } from './defaultPresets';
import { EMPTY, loadRules, myPresets, savePreset, saveRules, type Rules } from './ruleAssembler';

const box = 'w-full rounded-md border bg-transparent p-1 text-xs';

export function AuthorRulePanel({ work, episode }: { work: string; episode: string }) {
  const [r, setR] = useState<Rules>(EMPTY);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState('');
  const [mine, setMine] = useState(myPresets);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    setReady(false);
    loadRules(work, episode).then((v) => { if (live) { setR(v); setReady(true); } }, () => live && setMsg('규칙을 읽지 못했습니다.'));
    return () => { live = false; };
  }, [work, episode]);
  const set = (patch: Partial<Rules>) => {
    const next = { ...r, ...patch };
    setR(next);
    saveRules(work, episode, next).then(() => setMsg('저장됨'), () => setMsg('저장 실패'));
  };
  const chips = (list: Record<string, string>) => <div className="flex flex-wrap gap-1">{Object.keys(list).map((c) => {
    const on = r.chips.includes(c);
    return <button type="button" key={c} aria-pressed={on} className={`rounded-full border px-2 text-xs ${on ? 'bg-primary text-primary-foreground' : ''}`}
      onClick={() => set({ chips: on ? r.chips.filter((x) => x !== c) : [...r.chips, c] })}>#{c}</button>;
  })}</div>;
  const select = (label: string, key: 'textPreset' | 'artPreset', list: { name: string }[]) =>
    <select aria-label={label} className={box} value={r[key]} onChange={(e) => set({ [key]: e.target.value })}>
      <option value="">{label} 선택 안 함</option>{list.map((p) => <option key={p.name}>{p.name}</option>)}
    </select>;
  const area = (label: string, key: 'global' | 'art' | 'episode', hint: string) =>
    <label className="block text-xs">{label}<textarea className={box} rows={2} placeholder={hint} value={r[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>;

  return <><button type="button" className="tp-chip" onClick={() => dispatchEvent(new Event('tp-author-builder'))}>★ 내 규칙 폴더열기 저장</button>
  <details className="max-h-[50%] shrink-0 overflow-auto border-b p-2">
    <summary className="cursor-pointer font-bold">작가 규칙 · 프리셋</summary>
    <fieldset disabled={!ready} className="space-y-2 pt-2">
      {mine.length > 0 && <select aria-label="작가 저장 프리셋" className={box} value="" onChange={(e) => { const p = mine.find((x) => x.name === e.target.value); if (p) set(p.rules); }}>
        <option value="">작가 저장 프리셋 불러오기</option>{mine.map((p) => <option key={p.name}>{p.name}</option>)}
      </select>}
      {select('글/연출 프리셋', 'textPreset', TEXT_PRESETS)}{chips(TEXT_CHIPS)}
      {select('그림/화풍 프리셋', 'artPreset', ART_PRESETS)}{chips(ART_CHIPS)}
      {area('작품 고정 규칙', 'global', '한 줄에 하나. 예: 주인공은 반말 사용')}
      {area(`이번 회차(${episode}) 임시 규칙`, 'episode', '이번 회차에만 적용')}
      {area('그림 고정 태그(영어)', 'art', 'black lineart, -blurry (앞의 -는 제외)')}
      <div className="flex gap-1">
        <input className={box} aria-label="프리셋 이름" placeholder="프리셋 이름" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="button" className="shrink-0 rounded-md border px-2 text-xs" disabled={!name.trim()}
          onClick={() => { savePreset(name.trim(), r); setMine(myPresets()); setMsg('프리셋 저장됨'); }}>내 프리셋으로 저장</button>
      </div>
      <p role="status" className="text-xs">{msg}</p>
    </fieldset>
  </details></>;
}
