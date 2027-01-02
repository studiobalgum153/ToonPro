// 작가 전용 스타일·연출 규칙 빌더: 좌측 라이브러리 + 우측 3탭 에디터 + AI 지시문 미리보기
import { useEffect, useState } from 'react';
import { FloatWindow } from './FloatWindow';
import { rpc, writeLocal } from './bridge';
import { ACTS, SHOTS, STUDIO_ART, STUDIO_CAMERA, STUDIO_TEXT, activeStudio, loadTransform, newStudio, saveTransform, studioImage, studioList, studioText, type StudioPreset } from './ruleAssembler';
import { loadStyles } from './StylePresets';

const DIR = 'toonpro/presets';
const openBuilder = () => dispatchEvent(new Event('tp-author-builder'));
const store = (list: StudioPreset[]) => { localStorage.setItem('tp.studio.list', JSON.stringify(list)); dispatchEvent(new Event('tp-studio')); };
const select = (p?: StudioPreset) => {
  localStorage.setItem('tp.studio.active', JSON.stringify(p?.id ?? ''));
  if (p) { saveTransform({ ...loadTransform(), level: p.level }); if (p.styleId) dispatchEvent(new CustomEvent('tp-style-use', { detail: p.styleId })); }
  dispatchEvent(new Event('tp-studio'));
};
/** 그림 모델은 한글을 읽지 못하므로 글 엔진으로 영어 태그를 만듭니다. */
async function toEnglish(text: string) {
  if (!/[가-힣]/.test(text)) return '';
  const res = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', signal: AbortSignal.timeout(60000), body: JSON.stringify({ model: 'qwen2.5:7b', stream: false, prompt: `Convert to short comma-separated English image tags. Prefix things to avoid with "-". Output tags only.\n${text}` }) });
  if (!res.ok) throw new Error();
  return String((await res.json()).response).trim();
}

export function AuthorPresetChips() {
  const [, redraw] = useState(0);
  useEffect(() => { const f = () => redraw((v) => v + 1); addEventListener('tp-studio', f); return () => removeEventListener('tp-studio', f); }, []);
  const on = activeStudio()?.id;
  return <>
    {studioList().map((p) => <button key={p.id} className={'tp-chip ' + (on === p.id ? 'on' : '')} aria-pressed={on === p.id} style={{ borderColor: p.color }} onClick={() => select(on === p.id ? undefined : p)}><span style={{ color: p.color }}>● </span>{p.name}</button>)}
    <button className="tp-chip" onClick={openBuilder}>★ 내 규칙</button>
  </>;
}

export function AuthorRuleBuilderModal() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(studioList);
  const [p, setP] = useState(newStudio);
  const [tab, setTab] = useState(0);
  const [msg, setMsg] = useState('');
  const [styles, setStyles] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    const f = () => {
      setOpen(true); setP(activeStudio() ?? newStudio()); setList(studioList());
      void loadStyles().then(setStyles, () => {});
      // 폴더에만 있는 프리셋(재설치 등)을 불러옵니다.
      void rpc('fs:read', `${DIR}/index.json`).then((r) => {
        const saved: StudioPreset[] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.$b), (c) => c.charCodeAt(0))));
        const mine = studioList(), all = [...mine, ...saved.filter((x) => !mine.some((m) => m.id === x.id))];
        store(all); setList(all);
      }, () => {});
    };
    addEventListener('tp-author-builder', f);
    return () => removeEventListener('tp-author-builder', f);
  }, []);
  if (!open) return <FloatWindow top open={false} title="작가 규칙 빌더" onClose={() => setOpen(false)} width={1040} height={800}>{null}</FloatWindow>;
  const set = (patch: Partial<StudioPreset>) => setP({ ...p, ...patch });
  const persist = async (all: StudioPreset[], one?: StudioPreset) => {
    store(all); setList(all);
    if (one) await writeLocal(`${DIR}/${one.name.replace(/[\\/:*?"<>|]/g, '_')}.json`, JSON.stringify(one, null, 2));
    await writeLocal(`${DIR}/index.json`, JSON.stringify(all));
  };
  const save = async () => {
    if (!p.name.trim()) return setMsg('프리셋 이름을 입력해 주세요.');
    setMsg('저장 중…');
    let artEn = '', note = '';
    try { artEn = await toEnglish(p.art); } catch { note = ' 한글 그림 지시문은 글 엔진이 꺼져 있어 번역하지 못했습니다.'; }
    const next = { ...p, name: p.name.trim(), artEn };
    const all = [...list.filter((x) => x.id !== next.id), next];
    const done = persist(all, next);
    setP(next); select(next);
    await done.then(() => setMsg(`저장·적용했습니다 (${DIR}).` + note), () => setMsg('앱에는 적용했지만 폴더 저장에 실패했습니다. 브릿지를 확인해 주세요.' + note));
  };
  const box = 'w-full rounded-md border bg-background p-2';
  const chips = (names: string[]) => <div className="flex flex-wrap gap-1">{names.map((c) => <button key={c} className={'tp-chip ' + (p.chips.includes(c) ? 'on' : '')} aria-pressed={p.chips.includes(c)} onClick={() => set({ chips: p.chips.includes(c) ? p.chips.filter((x) => x !== c) : [...p.chips, c] })}>{c}</button>)}</div>;
  const sliders = (names: string[], key: 'acts' | 'shots', max: number) => names.map((n, i) => <label key={n} className="flex items-center gap-2"><span className="w-20">{n}</span><input className="flex-1" type="range" min="0" max={max} value={p[key][i]} onChange={(e) => set({ [key]: p[key].map((v, j) => (j === i ? +e.target.value : v)) })} /><span className="w-8">{p[key][i]}</span></label>);
  const area = (key: 'story' | 'cameraNote' | 'art', label: string, hint: string) => <label className="block">{label}<textarea className={box} rows={4} placeholder={hint} value={p[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>;
  const image = studioImage(p);
  return <FloatWindow top open title="작가 규칙 빌더" onClose={() => setOpen(false)} width={1040} height={800}><div onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setOpen(false); }}>
    <div className="flex h-[80vh] w-full flex-col bg-card text-sm text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-b p-3"><b>✦ 작가 전용 스타일 · 연출 규칙 빌더 (Author Rule Studio)</b>
        <input className="min-w-40 flex-1 rounded-md border bg-background p-1" aria-label="프리셋 이름" placeholder="프리셋 이름" value={p.name} onChange={(e) => set({ name: e.target.value })} />
        <input type="color" aria-label="대표 컬러" value={p.color} onChange={(e) => set({ color: e.target.value })} /><button aria-label="닫기" onClick={() => setOpen(false)}>✕</button></header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-48 shrink-0 space-y-1 overflow-auto border-r p-2"><button className="tp-chip w-full" onClick={() => setP(newStudio())}>+ 새 규칙</button>
          {list.map((x) => <button key={x.id} className={'tp-chip block w-full text-left ' + (x.id === p.id ? 'on' : '')} onClick={() => setP(x)}><span style={{ color: x.color }}>● </span>{x.name}</button>)}
          <button className="tp-chip w-full" onClick={() => setP({ ...p, id: newStudio().id, name: `${p.name} 복사본` })}>복제</button>
          <button className="tp-chip w-full" disabled={!list.some((x) => x.id === p.id)} onClick={() => { if (confirm('목록에서 삭제할까요?')) { void persist(list.filter((x) => x.id !== p.id)).catch(() => setMsg('폴더 반영 실패')); setP(newStudio()); } }}>삭제</button>
          <button className="tp-chip w-full" onClick={() => void rpc('fs:open', DIR).catch(() => setMsg('브릿지를 실행해 주세요.'))}>📁 폴더 열기</button></aside>
        <main className="min-w-0 flex-1 space-y-3 overflow-auto p-3">
          <div className="flex gap-1">{['✍️ 글 · 스토리 규칙', '🎬 카메라 · 연출 규칙', '🎨 그림 · 화풍 표현 규칙'].map((t, i) => <button key={t} className={'tp-chip ' + (tab === i ? 'on' : '')} onClick={() => setTab(i)}>{t}</button>)}</div>
          {tab === 0 && <>{chips(STUDIO_TEXT)}{sliders(ACTS, 'acts', 10)}<label className="flex items-center gap-2">반전 강도 {p.twist}<input type="range" min="1" max="5" value={p.twist} onChange={(e) => set({ twist: +e.target.value })} /></label>{area('story', '작가 직접 지시문', '예: 감정 폭발 씬 전에는 반드시 2컷 이상 침묵 연출을 넣을 것')}</>}
          {tab === 1 && <>{sliders(SHOTS, 'shots', 100)}{chips(Object.keys(STUDIO_CAMERA))}{area('cameraNote', '컷 전환 · 말풍선 배치 지시문', '예: 말풍선은 시선 흐름을 따라 오른쪽 위에서 왼쪽 아래로')}</>}
          {tab === 2 && <>{chips(Object.keys(STUDIO_ART))}
            <label className="block">데생 유지 ↔ 화풍 변환<select className={box} value={p.level} onChange={(e) => set({ level: +e.target.value as 1 | 2 | 3 })}><option value={1}>데생 유지</option><option value={2}>균형</option><option value={3}>화풍 변환 강하게</option></select></label>
            <label className="block">참조 스타일 샘플<select className={box} value={p.styleId} onChange={(e) => set({ styleId: e.target.value })}><option value="">연결 안 함</option>{styles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <button className="tp-chip" onClick={() => { setOpen(false); dispatchEvent(new Event('tp-style-new')); }}>원고 샘플 새로 등록 · LoRA 학습</button>
            {area('art', '그림 엔진 전용 추가 지시문', '예: 눈동자 하이라이트 크게, -3d')}</>}
          <div className="rounded-md border bg-background p-2 text-xs"><b>실시간 AI 적용 지시문 미리보기</b><pre className="whitespace-pre-wrap">{`[글 엔진]\n${studioText(p).join('\n')}\n\n[그림 엔진]\n${image.prompt}${image.negative ? `\n제외: ${image.negative}` : ''}${/[가-힣]/.test(p.art) ? '\n(한글 지시문은 저장할 때 영어 태그로 번역)' : ''}`}</pre></div>
        </main>
      </div>
      <footer className="flex items-center justify-end gap-2 border-t p-3"><span role="status">{msg}</span><button className="tp-chip on" onClick={() => void save()}>프리셋 저장 및 즉시 적용</button></footer>
    </div>
  </div></FloatWindow>;
}
