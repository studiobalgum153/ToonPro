// 콘티 단계: 컷 선택·확대, 캐릭터 배치, 구도, 연출 메모, 양식 전환. AI는 호출하지 않습니다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStudio } from './store';
import { useLibrary } from './StoryPanel';
import { CutPreview } from './Preview';
import { ComfyHelper } from './ComfyHelper';
import { roughSvg } from './rough';
import { uid, type Cut, type Mark } from './types';

const SHOTS = ['풀샷', '미디엄샷', '바스트샷', '클로즈업'];
const ANGLES = ['수평', '하이앵글', '로우앵글', '더치앵글', '버드아이뷰'];
const FORMS: Record<string, string[]> = {
  'ToonPro 카드': ['연출'], '한·일 애니': ['CUT', '화면', '내용·대사', 'SEC'], '할리우드': ['화면', '카메라·액션'],
  'CF': ['타임코드', '비주얼', '오디오·카피'], '만화·웹툰': ['화면', '지문·대사'],
};
const letter = (i: number) => String.fromCharCode(65 + (i % 26));
const Box = ({ title, children }: { title: string; children: ReactNode }) => <details open className="rounded-md border p-2"><summary className="cursor-pointer font-bold">{title}</summary><div className="mt-2 space-y-2">{children}</div></details>;

export function ContiBoard({ goStage }: { goStage: (i: number) => void }) {
  const s = useStudio();
  const lib = useLibrary();
  const [zoom, setZoom] = useState(220);
  const [form, setForm] = useState('ToonPro 카드');
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom((z) => Math.max(120, Math.min(600, z - e.deltaY * 0.5))); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const cut = s.cut;
  const patch = (label: string, p: Partial<Cut>) => cut && s.updateCut(label, cut.id, (c) => ({ ...c, ...p }));
  const patchMark = (id: string, p: Partial<Mark>) => patch('배치 수정', { marks: cut?.marks?.map((m) => (m.id === id ? { ...m, ...p } : m)) ?? [] });
  const names = (c: Cut) => lib.characters.filter((ch) => c.marks?.some((m) => m.charId === ch.id)).map((ch) => ch.name).join(', ');
  const bg = (c: Cut) => lib.backgrounds.find((b) => b.id === c.bgId);
  const talk = (c: Cut) => c.bubbles.map((b) => `${b.who}: ${b.text}`).join(' / ');
  const frame = (c: Cut) => <div className="relative shrink-0" style={{ width: zoom }}>
    <CutPreview cut={c} active={c.id === cut?.id} onClick={() => s.selectCut(c.id)} />
    {!c.marks?.length && !c.nodes.some((n) => n.name === 'AI 그림') && <svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMid meet" className="pointer-events-none absolute inset-0 size-full" dangerouslySetInnerHTML={{ __html: roughSvg(c, s.doc.scenes.find((sc) => sc.cuts.some((x) => x.id === c.id))?.cuts.map((x) => x.note).join(' ')) }} />}
    <div className="pointer-events-none absolute inset-0">{(c.marks ?? []).map((m) => {
      const ch = lib.characters.find((x) => x.id === m.charId);
      if (!ch) return null;
      return <div key={m.id} className="absolute" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%`, border: `2px solid ${ch.color}` }}>
        {ch.images[0] && <img src={ch.images[0]} alt="" className="size-full object-contain opacity-70" style={{ transform: m.flip ? 'scaleX(-1)' : undefined }} />}
        <span className="absolute left-0 top-0 px-2 text-sm" style={{ background: ch.color, color: '#fff' }}>{ch.name}</span>
      </div>;
    })}</div>
  </div>;
  const cell = (c: Cut, col: string, n: number) => {
    if (col === '화면' || col === '비주얼') return frame(c);
    const text = col === 'CUT' ? `${n}` : col === 'SEC' ? (c.sec ? `${c.sec}초` : '-') : col === '타임코드' ? `${c.sec ?? 0}초` : [c.shot, c.angle, c.camera, c.note, talk(c), c.sfx && `효과음: ${c.sfx}`].filter(Boolean).join(' · ') || '-';
    return <div className="min-w-0 flex-1 whitespace-pre-wrap">{text}</div>;
  };

  return <div className="flex min-h-0 flex-1 text-sm">
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        {Object.keys(FORMS).map((f) => <button key={f} className={'rounded-full border px-2 py-1 ' + (form === f ? 'border-primary font-bold' : '')} onClick={() => setForm(f)}>{f}</button>)}
        <label className="ml-auto">확대 <input type="range" min="120" max="600" value={zoom} onChange={(e) => setZoom(+e.target.value)} /></label>
        <button className="rounded-md border px-2 py-1" onClick={() => setZoom(Math.max(120, Math.min(600, ((view.current?.clientHeight ?? 500) - 80) * (2 / 3))))}>화면 맞춤</button>
      </div>
      <div ref={view} className="min-h-0 flex-1 space-y-4 overflow-auto bg-desk p-4">
        {s.doc.scenes.map((sc, i) => <section key={sc.id} className="space-y-2">
          <b>Scene {letter(i)} · {sc.name}</b>
          {form !== 'ToonPro 카드' && <div className="flex gap-2 font-bold">{FORMS[form]!.map((h) => <span key={h} className="flex-1">{h}</span>)}</div>}
          <div className={form === 'ToonPro 카드' ? 'flex flex-wrap gap-3' : 'space-y-2'}>{sc.cuts.map((c, j) => <div key={c.id} onClick={() => s.selectCut(c.id)} className={'rounded-md border-2 bg-card p-2 ' + (c.id === cut?.id ? 'border-primary' : '')}>
            {form === 'ToonPro 카드'
              ? <div className="space-y-1" style={{ width: zoom }}><b>#{j + 1} {c.shot} {c.angle}</b>{frame(c)}<div>{bg(c) && `배경 ${bg(c)!.code} · `}{names(c)}</div>{c.camera && c.camera !== '고정' && <div className="font-bold">🎥 {c.camera}{c.sec ? ` · ${c.sec}초` : ''}</div>}<div className="whitespace-pre-wrap">{c.note}</div>{c.bubbles.map((b) => <div key={b.id}>💬 {b.who && `${b.who}: `}{b.text}</div>)}{c.sfx && <div>🔊 {c.sfx}</div>}</div>
              : <div className="flex gap-2">{FORMS[form]!.map((h) => <div key={h} className="flex flex-1 items-start">{cell(c, h, j + 1)}</div>)}</div>}
          </div>)}</div>
        </section>)}
      </div>
    </div>
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card">
      {cut ? <div key={cut.id} className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        <b>{s.scene?.name} / {cut.name}</b>
        <Box title="캐릭터·배경 연결">
          <select aria-label="배경" className="w-full rounded-md border bg-card p-1" value={cut.bgId ?? ''} onChange={(e) => patch('배경', { bgId: e.target.value })}><option value="">배경 선택 안 함</option>{lib.backgrounds.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select>
          <div className="flex flex-wrap gap-2">{lib.characters.map((ch) => <button key={ch.id} className="rounded-md border px-2 py-1" style={{ borderColor: ch.color }} onClick={() => patch('캐릭터 배치', { marks: [...(cut.marks ?? []), { id: uid('mark'), charId: ch.id, x: 0.25, y: 0.3, w: 0.45, h: 0.6 }] })}>＋ {ch.name}</button>)}</div>
          {!lib.characters.length && <div>상단 ‘콘티·자료실’에서 캐릭터를 먼저 등록하세요.</div>}
          {(cut.marks ?? []).map((m, i) => { const ch = lib.characters.find((x) => x.id === m.charId); return ch && <div key={m.id} className="space-y-1 rounded-md border-2 p-2" style={{ borderColor: ch.color }}>
            <b>캐릭터 {letter(i)} · {ch.name}</b>
            {(['outfit', 'item'] as const).map((k) => <input key={k + m[k]} defaultValue={m[k] ?? ''} placeholder={k === 'outfit' ? '복장' : '소품'} className="w-full rounded-md border bg-card p-1" onBlur={(e) => e.currentTarget.value !== (m[k] ?? '') && patchMark(m.id, { [k]: e.currentTarget.value })} />)}
            {([['크기', 'w', 0.1], ['좌우', 'x', 0], ['상하', 'y', 0]] as const).map(([label, k, min]) => <label key={k} className="flex gap-2">{label}<input type="range" min={min} max="1" step="0.05" className="flex-1" value={m[k]} onChange={(e) => patchMark(m.id, k === 'w' ? { w: +e.target.value, h: Math.min(1, +e.target.value * 1.33) } : { [k]: +e.target.value })} /></label>)}
            <div className="flex justify-between"><button onClick={() => patchMark(m.id, { flip: !m.flip })}>좌우 반전</button><button onClick={() => patch('배치 삭제', { marks: cut.marks?.filter((x) => x.id !== m.id) ?? [] })}>빼기</button></div>
          </div>; })}
        </Box>
        <Box title="구도·카메라">
          {([['shot', SHOTS], ['angle', ANGLES]] as const).map(([k, list]) => <div key={k} className="flex flex-wrap gap-2">{list.map((v) => <button key={v} className={'rounded-full border px-2 py-1 ' + (cut[k] === v ? 'border-primary font-bold' : '')} onClick={() => patch('구도', { [k]: v })}>{v}</button>)}</div>)}
          <button className="rounded-md border px-2 py-1" onClick={() => patch('구도 반전', { marks: cut.marks?.map((m) => ({ ...m, x: Math.max(0, 1 - m.x - m.w), flip: !m.flip })) ?? [] })}>배치 전체 좌우 반전</button>
          <label className="flex gap-2">시간(초)<input type="number" min="0" key={cut.sec} defaultValue={cut.sec ?? ''} className="w-24 rounded-md border bg-card p-1" onBlur={(e) => patch('시간', { sec: +e.target.value })} /></label>
        </Box>
        <Box title="작가 연출 의도"><textarea key={cut.note} defaultValue={cut.note ?? ''} rows={5} placeholder="상황, 조명, 카메라 움직임, 연기 지시" className="w-full rounded-md border bg-card p-2" onBlur={(e) => e.currentTarget.value !== (cut.note ?? '') && patch('연출 의도', { note: e.currentTarget.value })} /></Box>
      </div> : <div className="flex-1 p-3">컷을 선택하세요.</div>}
      <div className="max-h-[50%] space-y-2 overflow-auto border-t p-3">
        <ComfyHelper />
        <button className="w-full rounded-md border border-primary py-2 font-bold" onClick={() => goStage(2)}>다음 단계: 데생</button>
        <div className="flex gap-2"><button className="flex-1 rounded-md border py-1" onClick={() => goStage(3)}>펜터치로</button><button className="flex-1 rounded-md border py-1" onClick={() => goStage(4)}>채색으로</button></div>
        <button disabled className="w-full rounded-md border py-1 opacity-50">원고 바로 완성 (AI 연결 필요)</button>
      </div>
    </aside>
  </div>;
}
