// 콘티·자료실: 색 마커와 상황 설명. AI를 호출하지 않으며 마커는 미리보기·내보내기에 포함되지 않습니다.
import { useEffect, useState, useSyncExternalStore, type PointerEvent as RPE } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { loadMeta, saveMeta } from './storage';
import { H, W, uid, type Cut, type Mark } from './types';

export const COLORS = ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#d81b60', '#6d4c41'];
interface Character { id: string; name: string; color: string; traits: string; images: string[] }
interface Background { id: string; code: string; name: string; images: string[] }
interface Library { characters: Character[]; backgrounds: Background[]; samples: string[] }

let lib: Library = { characters: [], backgrounds: [], samples: [] };
let ready = false; // 읽기에 실패하면 저장하지 않아 기존 자료를 덮어쓰지 않습니다.
let loading = false;
let labels = true;
let version = 0;
const subs = new Set<() => void>();
const emit = () => { version++; subs.forEach((f) => f()); };

export function useLibrary() {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version, () => 0);
  useEffect(() => {
    if (ready || loading) return;
    loading = true;
    loadMeta<Library>('library')
      .then((v) => { if (v) lib = v; ready = true; emit(); })
      .catch(() => toast.error('자료실을 읽지 못했습니다. 새로고침해 주세요.'))
      .finally(() => { loading = false; });
  }, []);
  return lib;
}

function setLib(fn: (l: Library) => Library) {
  if (!ready) { toast.error('자료실을 아직 읽지 못했습니다.'); return; }
  lib = fn(lib);
  emit();
  saveMeta('library', lib).catch(() => toast.error('자료실 저장에 실패했습니다.'));
}

async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.9);
}

function Images({ list, onChange }: { list: string[]; onChange: (fn: (l: string[]) => string[]) => void }) {
  return <div className="flex flex-wrap gap-2">
    {list.map((src, i) => <button key={i} title="눌러서 삭제" onClick={() => confirm('이 이미지를 삭제할까요?') && onChange((l) => l.filter((_, j) => j !== i))}><img src={src} alt="" className="size-16 rounded-md border object-cover" /></button>)}
    <label className="grid size-16 cursor-pointer place-items-center rounded-md border border-dashed text-sm">＋
      <input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        try { const added = await Promise.all(files.map(shrink)); onChange((l) => [...l, ...added]); }
        catch { toast.error('이미지를 읽을 수 없습니다.'); }
      }} />
    </label>
  </div>;
}

/** 입력을 마치면(포커스를 벗어나면) 저장합니다. */
function Field({ value, save, placeholder, area }: { value: string; save: (v: string) => void; placeholder: string; area?: boolean }) {
  const Tag = area ? 'textarea' : 'input';
  return <Tag key={value} defaultValue={value} placeholder={placeholder} aria-label={placeholder} rows={area ? 4 : undefined}
    className="w-full rounded-md border bg-card px-2 py-1 text-sm"
    onBlur={(e: { currentTarget: { value: string } }) => { if (e.currentTarget.value !== value) save(e.currentTarget.value); }} />;
}

const castOf = (cut: Cut, l: Library) => l.characters.filter((c) => cut.marks?.some((m) => m.charId === c.id));

export function CutSummary({ cut }: { cut: Cut }) {
  const l = useLibrary();
  const bg = l.backgrounds.find((b) => b.id === cut.bgId);
  return <small>
    {bg && <>배경 {bg.code} {bg.name} · </>}
    {castOf(cut, l).map((c) => <span key={c.id} style={{ color: c.color }}>● {c.name} </span>)}
    {cut.note && <><br />{cut.note.slice(0, 60)}</>}
  </small>;
}

export function Marks() {
  const s = useStudio();
  const l = useLibrary();
  const [drag, setDrag] = useState<{ mark: Mark; start: Mark; x: number; y: number; size: boolean } | null>(null);
  const cut = s.cut;
  if (!cut || !labels) return null;
  const down = (e: RPE, m: Mark, size: boolean) => {
    e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ mark: m, start: m, x: e.clientX, y: e.clientY, size });
  };
  const move = (e: RPE) => {
    e.stopPropagation();
    if (!drag) return;
    const r = (-s.rotation * Math.PI) / 180;
    const sx = e.clientX - drag.x, sy = e.clientY - drag.y;
    let dx = (sx * Math.cos(r) - sy * Math.sin(r)) / (W * s.zoom);
    const dy = (sx * Math.sin(r) + sy * Math.cos(r)) / (H * s.zoom);
    if (s.flip) dx = -dx;
    const b = drag.start;
    const clamp = (v: number, min: number) => Math.max(min, Math.min(1, v));
    setDrag({ ...drag, mark: drag.size ? { ...b, w: clamp(b.w + dx, 0.08), h: clamp(b.h + dy, 0.05) } : { ...b, x: clamp(b.x + dx, 0), y: clamp(b.y + dy, 0) } });
  };
  const up = (e: RPE) => {
    e.stopPropagation();
    if (!drag) return;
    const next = drag.mark;
    s.updateCut('마커 이동', cut.id, (c) => ({ ...c, marks: (c.marks ?? []).map((m) => (m.id === next.id ? next : m)) }));
    setDrag(null);
  };
  return <>{(cut.marks ?? []).map((raw) => {
    const m = drag?.mark.id === raw.id ? drag.mark : raw;
    const ch = l.characters.find((c) => c.id === m.charId);
    if (!ch) return null;
    const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
    return <div key={m.id} style={{ position: 'absolute', left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%`, border: `2px solid ${ch.color}`, background: `${ch.color}22`, pointerEvents: 'none' }}>
      <span {...handlers} onPointerDown={(e) => down(e, raw, false)} style={{ position: 'absolute', left: 0, top: 0, background: ch.color, color: '#fff', padding: '2px 6px', fontSize: 12, cursor: 'move', pointerEvents: 'auto', touchAction: 'none', whiteSpace: 'nowrap', transform: s.flip ? 'scaleX(-1)' : undefined }}>{ch.name}</span>
      <span {...handlers} aria-label="마커 크기 조절" onPointerDown={(e) => down(e, raw, true)} style={{ position: 'absolute', right: -6, bottom: -6, width: 14, height: 14, background: ch.color, cursor: 'nwse-resize', pointerEvents: 'auto', touchAction: 'none' }} />
    </div>;
  })}</>;
}

export function StoryPanel() {
  const s = useStudio();
  const l = useLibrary();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'cut' | 'lib'>('cut');
  useEffect(() => {
    const on = (e: Event) => { const v = (e as CustomEvent<boolean>).detail; setOpen(v); if (v) setTab('cut'); };
    addEventListener('story-panel', on);
    return () => removeEventListener('story-panel', on);
  }, []);
  const cut = s.cut;
  const patch = (label: string, fn: (c: Cut) => Cut) => cut && s.updateCut(label, cut.id, fn);
  const editChar = (id: string, p: Partial<Character> | ((c: Character) => Partial<Character>)) => setLib((v) => ({ ...v, characters: v.characters.map((c) => (c.id === id ? { ...c, ...(typeof p === 'function' ? p(c) : p) } : c)) }));
  const editBg = (id: string, fn: (b: Background) => Background) => setLib((v) => ({ ...v, backgrounds: v.backgrounds.map((b) => (b.id === id ? fn(b) : b)) }));
  const addChar = () => setLib((v) => {
    const color = COLORS.find((x) => !v.characters.some((c) => c.color === x));
    if (!color) { toast.info('캐릭터는 8명까지 등록할 수 있습니다.'); return v; }
    return { ...v, characters: [...v.characters, { id: uid('char'), name: `캐릭터${v.characters.length + 1}`, color, traits: '', images: [] }] };
  });
  const addBg = () => setLib((v) => {
    const code = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((x) => !v.backgrounds.some((b) => b.code === x));
    return code ? { ...v, backgrounds: [...v.backgrounds, { id: uid('bg'), code, name: '', images: [] }] } : v;
  });
  const btn = 'rounded-md border px-2 py-1 text-sm';
  return <>
    <button className={'plain-button ' + (open ? 'active' : '')} onClick={() => setOpen((v) => !v)}>● 콘티·자료실</button>
    {open && <aside role="dialog" aria-label="콘티·자료실" className="fixed bottom-0 right-0 top-0 z-40 w-80 space-y-3 overflow-auto border-l bg-card p-3 text-sm shadow-lg">
      <div className="flex gap-2">
        <button className={btn + (tab === 'cut' ? ' font-bold' : '')} onClick={() => setTab('cut')}>컷 설정</button>
        <button className={btn + (tab === 'lib' ? ' font-bold' : '')} onClick={() => setTab('lib')}>자료실</button>
        <button className={btn + ' ml-auto'} onClick={() => setOpen(false)}>닫기</button>
      </div>
      {tab === 'cut' && cut && <div key={cut.id} className="space-y-3">
        <b>{s.scene?.name} / {cut.name}</b>
        <label className="flex gap-2"><input type="checkbox" checked={labels} onChange={(e) => { labels = e.target.checked; emit(); }} />색 마커 보기</label>
        <select aria-label="배경" className="w-full rounded-md border bg-card p-1" value={cut.bgId ?? ''} onChange={(e) => patch('배경 선택', (c) => ({ ...c, bgId: e.target.value }))}>
          <option value="">배경 선택 안 함</option>
          {l.backgrounds.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-2">
          {l.characters.map((ch) => <button key={ch.id} className={btn} style={{ borderColor: ch.color, color: ch.color }} onClick={() => { labels = true; emit(); patch('마커 추가', (c) => ({ ...c, marks: [...(c.marks ?? []), { id: uid('mark'), charId: ch.id, x: 0.3, y: 0.3, w: 0.3, h: 0.3 }] })); }}>＋ {ch.name}</button>)}
          {!l.characters.length && <span>자료실에서 캐릭터를 먼저 등록하세요.</span>}
        </div>
        {castOf(cut, l).map((ch) => <div key={ch.id} className="space-y-1">
          <div className="flex justify-between" style={{ color: ch.color }}><b>● {ch.name}</b><button onClick={() => patch('마커 삭제', (c) => ({ ...c, marks: (c.marks ?? []).filter((m) => m.charId !== ch.id) }))}>컷에서 빼기</button></div>
          <Field value={cut.acts?.[ch.id] ?? ''} placeholder="행동·표정" save={(v) => patch('행동·표정', (c) => ({ ...c, acts: { ...c.acts, [ch.id]: v } }))} />
        </div>)}
        <b>작가의 의도·상황 설명</b>
        <Field area value={cut.note ?? ''} placeholder="예: 고개를 숙이고 주먹을 쥔다. 아래에서 올려다본 구도." save={(v) => patch('상황 설명', (c) => ({ ...c, note: v }))} />
      </div>}
      {tab === 'lib' && <div className="space-y-3">
        <div className="flex justify-between"><b>캐릭터</b><button className={btn} onClick={addChar}>추가</button></div>
        {l.characters.map((c) => <div key={c.id} className="space-y-1 rounded-md border-2 p-2" style={{ borderColor: c.color }}>
          <Field value={c.name} placeholder="이름" save={(name) => editChar(c.id, { name })} />
          <Field value={c.traits} placeholder="외형·복장 특징" save={(traits) => editChar(c.id, { traits })} />
          <Images list={c.images} onChange={(fn) => editChar(c.id, (x) => ({ images: fn(x.images) }))} />
          <button onClick={() => confirm(`${c.name}을(를) 삭제할까요?`) && setLib((v) => ({ ...v, characters: v.characters.filter((x) => x.id !== c.id) }))}>삭제</button>
        </div>)}
        <div className="flex justify-between"><b>배경</b><button className={btn} onClick={addBg}>추가</button></div>
        {l.backgrounds.map((b) => <div key={b.id} className="space-y-1 rounded-md border p-2">
          <b>배경 {b.code}</b>
          <Field value={b.name} placeholder="배경 이름" save={(name) => editBg(b.id, (x) => ({ ...x, name }))} />
          <Images list={b.images} onChange={(fn) => editBg(b.id, (x) => ({ ...x, images: fn(x.images) }))} />
          <button onClick={() => confirm('이 배경을 삭제할까요?') && setLib((v) => ({ ...v, backgrounds: v.backgrounds.filter((x) => x.id !== b.id) }))}>삭제</button>
        </div>)}
        <b>화풍 샘플 (완성 원고)</b>
        <Images list={l.samples} onChange={(fn) => setLib((v) => ({ ...v, samples: fn(v.samples) }))} />
      </div>}
    </aside>}
  </>;
}
