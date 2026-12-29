// 서류철 클립 탭. 현재 탭은 기존 저장소에, 나머지는 IndexedDB의 tab:<id>에 보관합니다.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import * as db from './storage';
import { sampleDoc } from './types';
import { folderAutosave } from './FolderSave';
import type { Doc } from './types';

interface Tab { id: string; title: string }
interface Saved { doc: Doc; images: [string, Blob][]; sel?: any; zoom: number }
interface Index { open: Tab[]; recent: Tab[]; active: string }
let opener: ((doc: Doc, images: [string, Blob][]) => Promise<void>) | null = null;
export const openInNewTab = (doc: Doc, images: [string, Blob][]) => opener ? opener(doc, images) : Promise.reject(new Error('탭 준비 전'));
const label = (d: Doc) => `${d.title} · ${d.episode}${/^\d+$/.test(d.episode) ? '회' : ''}`;

export function TabBar() {
  const s = useStudio();
  const latest = useRef(s);
  latest.current = s;
  const [index, setIndex] = useState<Index | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null); // 이름을 바꾸는 탭 id

  useEffect(() => {
    if (!s.loaded) return;
    void db.loadMeta<Index>('tabs').then((v) => {
      const id = crypto.randomUUID();
      setIndex(v ?? { open: [{ id, title: label(latest.current.doc) }], recent: [], active: id });
    });
  }, [s.loaded]);
  useEffect(() => { if (index) void db.saveMeta('tabs', index); }, [index]);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (e) { console.error(e); toast.error('작업 탭을 처리하지 못했습니다. 탭은 그대로 둡니다.'); }
    finally { setBusy(false); }
  };
  // 현재 탭을 보관합니다. 실패하면 예외를 던져 전환하지 않습니다.
  const stash = async () => {
    if (!index?.active) return;
    const { doc, layers, sel, zoom, saveNow } = latest.current;
    await saveNow();
    const images: [string, Blob][] = [];
    for (const [id, c] of layers) {
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('레이어 변환 실패');
      images.push([id, blob]);
    }
    await db.saveMeta(`tab:${index.active}`, { doc, images, sel, zoom } satisfies Saved);
  };
  const show = async (data: Saved) => {
    await latest.current.openDoc(data.doc, data.images, data.sel);
    latest.current.setZoom(data.zoom);
  };
  const titled = (list: Index) => ({ ...list, open: list.open.map((t) => t.id === list.active ? { ...t, title: label(latest.current.doc) } : t) });

  const activate = (tab: Tab) => run(async () => {
    if (!index || tab.id === index.active) return;
    await stash();
    const data = await db.loadMeta<Saved>(`tab:${tab.id}`);
    if (!data) throw new Error('보관본 없음');
    const base = titled(index);
    await show(data);
    setIndex({ open: base.open.some((t) => t.id === tab.id) ? base.open : [...base.open, tab], recent: base.recent.filter((t) => t.id !== tab.id), active: tab.id });
  });
  const add = async (doc: Doc, images: [string, Blob][]) => {
    if (!index) throw new Error('탭 준비 전');
    await stash();
    const names = [...index.open, ...index.recent].map((t) => t.title);
    let title = doc.title;
    for (let n = 2; names.includes(label({ ...doc, title })); n++) title = `${doc.title} (${n})`;
    const next = { ...doc, title };
    const id = crypto.randomUUID();
    const base = titled(index);
    await show({ doc: next, images, zoom: 0.55 });
    setIndex({ ...base, open: [...base.open, { id, title: label(next) }], active: id });
  };
  opener = index ? add : null;

  const close = (tab: Tab) => run(async () => {
    if (!index) return;
    const active = tab.id === index.active;
    if (active) { await stash(); await folderAutosave?.(); }
    const base = titled(index);
    const closed = base.open.find((t) => t.id === tab.id)!;
    const open = base.open.filter((t) => t.id !== tab.id);
    let next = base.active;
    if (active) {
      next = open[0]?.id ?? '';
      const data = next ? await db.loadMeta<Saved>(`tab:${next}`) : undefined;
      if (data) await show(data); else if (next) throw new Error('보관본 없음');
    }
    setIndex({ open, recent: [closed, ...base.recent], active: next });
  });

  const blank = () => run(async () => {
    const d = sampleDoc();
    const scene = d.scenes[0]!;
    const cut = scene.cuts[0]!;
    await add({ ...d, title: '새 작품', episode: '1', story: '', scenes: [{ ...scene, name: '장면 1', cuts: [{ ...cut, name: '컷 1', bubbles: [] }] }] }, []);
  });
  const load = (f?: File) => f && run(async () => {
    const data = JSON.parse(await f.text()) as { app: string; doc: Doc; images: Record<string, string> };
    if (data.app !== 'toonpro' || !data.doc?.scenes) throw new Error('format');
    await add(data.doc, await Promise.all(Object.entries(data.images).map(async ([id, url]) => [id, await (await fetch(url)).blob()] as [string, Blob])));
  });

  const rename = (value: string) => {
    if (editing === null || !index) return;
    setEditing(null);
    const title = value.trim();
    const { doc, updateDoc } = latest.current;
    if (!title || title === doc.title) return;
    // 같은 이름이면 같은 폴더를 덮어쓰므로 막습니다.
    const others = [...index.open, ...index.recent].filter((x) => x.id !== index.active).map((x) => x.title);
    if (others.includes(label({ ...doc, title }))) { toast.error('같은 이름의 작업이 이미 있습니다.'); return; }
    updateDoc('작품 이름 변경', (d) => ({ ...d, title }));
  };

  if (!index) return null;
  const recent = index.recent[0];
  return <div style={{ position: 'relative' }}>
    <div role="tablist" className="clips">
      {index.open.map((t) => <div key={t.id} className={'clip' + (t.id === index.active ? ' on' : '')}>
        {editing === t.id && t.id === index.active
          ? <input autoFocus aria-label="작품 이름" defaultValue={s.doc.title} maxLength={60} style={{ width: 160, background: 'transparent', color: 'inherit' }} onFocus={(e) => e.target.select()} onBlur={(e) => rename(e.target.value)}
              onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = s.doc.title; e.currentTarget.blur(); } }} />
          : <button role="tab" aria-selected={t.id === index.active} disabled={busy} title="더블클릭하면 이름 변경" onDoubleClick={() => t.id === index.active && setEditing(t.id)} onClick={() => void activate(t)}>{t.id === index.active ? `${label(s.doc)}${s.saveState === 'saved' ? '' : ' ●'}` : t.title}</button>}
        <button className="clip-x" aria-label={`${t.title} 닫기`} disabled={busy} onClick={() => void close(t)}>×</button>
      </div>)}
      <button className="clip" disabled={busy} onClick={() => void blank()}>＋ 새 작업</button>
      <button className="clip" disabled={busy} onClick={() => file.current?.click()}>📂 불러오기</button>
      <input ref={file} type="file" accept=".toonpro" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {!index.open.length && <div className="welcome">
      <svg width="88" height="88" viewBox="0 0 64 64" fill="none" stroke="#7c6cf4" strokeWidth="3" strokeLinejoin="round" aria-hidden="true"><path d="M6 6h52v52H6zM6 26l52-8M30 22v36" opacity=".45" /><path d="M46 28l12 12-18 16-8 2 2-8zM46 42l-10 12" fill="var(--card)" /></svg>
      <h2>ToonPro</h2>
      <div className="launch">
        <button disabled={busy} onClick={() => void blank()}><span>✨</span>새 작품 시작하기</button>
        <button disabled={busy} onClick={() => file.current?.click()}><span>📂</span>내 컴퓨터에서 원고 불러오기</button>
        <button disabled={busy || !recent} onClick={() => recent && void activate(recent)}><span>📁</span>{recent ? `최근 작업 열기: ${recent.title}` : '최근 작업 없음'}</button>
      </div>
      {index.recent.slice(1, 6).map((t) => <button key={t.id} onClick={() => void activate(t)}>{t.title}</button>)}
      <p className="brand-sign">© 2026 <b>StudioBalgum</b>. All rights reserved.</p>
    </div>}
  </div>;
}
