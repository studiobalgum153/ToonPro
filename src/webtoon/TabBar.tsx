// 서류철 클립 탭. 현재 탭은 기존 저장소에, 나머지는 IndexedDB의 tab:<id>에 보관합니다.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import * as db from './storage';
import { sampleDoc } from './types';
import { folderAutosave } from './FolderSave';
import type { Doc } from './types';

interface Tab { id: string; title: string; dirty?: boolean }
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
    skip.current = true;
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
    skip.current = true;
    await show({ doc: next, images, zoom: 0.55 });
    setIndex({ ...base, open: [...base.open, { id, title: label(next) }], active: id });
  };
  opener = index ? add : null;

  const close = (tab: Tab, keepChanges: boolean) => run(async () => {
    if (!index) return;
    const active = tab.id === index.active;
    if (keepChanges) {
      if (active) { await stash(); await folderAutosave?.(); }
      await db.saveMeta(`saved:${tab.id}`, await db.loadMeta(`tab:${tab.id}`));
    } else if (tab.dirty) {
      const last = await db.loadMeta<Saved>(`saved:${tab.id}`);
      if (!last) throw new Error('되돌릴 저장본 없음');
      await db.saveMeta(`tab:${tab.id}`, last);
    } else if (active) await stash();
    setAsking(null);
    const base = titled(index);
    const closed = { ...base.open.find((t) => t.id === tab.id)!, dirty: false };
    const open = base.open.filter((t) => t.id !== tab.id);
    let next = base.active;
    if (active) {
      next = open[0]?.id ?? '';
      const data = next ? await db.loadMeta<Saved>(`tab:${next}`) : undefined;
      if (data) { skip.current = true; await show(data); } else if (next) throw new Error('보관본 없음');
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

  const [asking, setAsking] = useState<Tab | null>(null);
  const skip = useRef(false); // 탭을 불러올 때의 변화는 '수정'으로 보지 않습니다.
  useEffect(() => {
    if (!s.loaded || !index) return;
    if (skip.current) { skip.current = false; return; }
    setIndex((v) => v && { ...v, open: v.open.map((x) => (x.id === v.active ? { ...x, dirty: true } : x)) });
  }, [s.doc, s.versions, s.loaded]);
  // 마지막으로 '저장'한 상태가 없으면 지금 상태를 기준으로 남깁니다.
  useEffect(() => {
    const tab = index?.open.find((x) => x.id === index.active);
    if (!tab || tab.dirty || busy) return;
    void db.loadMeta(`saved:${tab.id}`).then(async (v) => { if (!v) { await stash(); await keep(tab.id); } });
  }, [index?.active, busy]);
  const keep = async (id: string) => db.saveMeta(`saved:${id}`, await db.loadMeta(`tab:${id}`));
  const markSaved = (id: string) => setIndex((v) => v && { ...v, open: v.open.map((x) => (x.id === id ? { ...x, dirty: false } : x)) });
  const save = (tab: Tab) => run(async () => {
    if (tab.id === index?.active) { await stash(); await folderAutosave?.(); }
    await keep(tab.id);
    markSaved(tab.id);
    toast.success('저장했습니다.');
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tab = index?.open.find((x) => x.id === index.active);
      if (tab && (e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); void save(tab); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  const requestClose = (tab: Tab) => (tab.dirty ? setAsking(tab) : void close(tab, false));

  if (!index) return null;
  const current = index.open.find((x) => x.id === index.active);
  return <div className={'clip-root' + (index.open.length ? '' : ' empty')}>
    <div role="tablist" className="clips">
      <button type="button" className="tab-action" disabled={busy} onClick={() => void blank()}>+ 새 작업</button>
      <button type="button" className="tab-action" disabled={busy} onClick={() => file.current?.click()}>불러오기</button>
      {index.open.map((t) => <div key={t.id} className={'clip' + (t.id === index.active ? ' on' : '')}>
        {editing === t.id && t.id === index.active
          ? <input autoFocus aria-label="작품 이름" defaultValue={s.doc.title} maxLength={60} style={{ width: 160, background: 'transparent', color: 'inherit' }} onFocus={(e) => e.target.select()} onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => { if (!e.nativeEvent.isComposing && e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(null); }} />
          : <button type="button" role="tab" aria-selected={t.id === index.active} disabled={busy} title="더블클릭하면 이름 변경" onDoubleClick={() => t.id === index.active && setEditing(t.id)} onClick={() => void activate(t)}>{t.id === index.active ? label(s.doc) : t.title}{t.dirty ? ' ●' : ''}</button>}
        <button type="button" className="clip-x" aria-label={`${t.title} 닫기`} disabled={busy} onClick={() => requestClose(t)}>×</button>
      </div>)}
      {current && <span className="tab-end">
        <button type="button" className="tab-action" disabled={busy} onClick={() => void save(current)}>저장</button>
        <button type="button" className="tab-action" disabled={busy} onClick={() => requestClose(current)}>작업 종료</button>
      </span>}
      <input ref={file} type="file" accept=".toon,.toonpro" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {!index.open.length && <div className="welcome">
      <h2>Toon<b>Pro</b></h2>
      <p>StudioBalgum 웹툰 스튜디오</p>
      <div className="welcome-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void blank()}>+ 새 작품 시작하기</button>
        <button type="button" disabled={busy} onClick={() => file.current?.click()}>내 컴퓨터에서 원고 불러오기</button>
      </div>
      <section><h3>최근 작업 열기</h3>
        {index.recent.length ? index.recent.slice(0, 6).map((t) => <button type="button" key={t.id} disabled={busy} onClick={() => void activate(t)}><span>{t.title}</span><span aria-hidden="true">→</span></button>) : <p>아직 최근 작업이 없습니다.</p>}
      </section>
      <small>© 2026 StudioBalgum. All rights reserved.</small>
    </div>}
    {asking && <div className="ask-back">
      <div role="alertdialog" aria-modal="true" aria-label="작업 종료 확인" className="ask">
        <p>변경 사항을 저장하고 종료하시겠습니까?</p><small>{asking.title}</small>
        <div>
          <button type="button" autoFocus onClick={() => setAsking(null)}>취소</button>
          <button type="button" disabled={busy} onClick={() => void close(asking, false)}>저장 안 함</button>
          <button type="button" className="primary" disabled={busy} onClick={() => void close(asking, true)}>저장 후 종료</button>
        </div>
      </div>
    </div>}
  </div>;
}
