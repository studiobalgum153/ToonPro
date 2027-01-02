import { ACCEPT, handleFileLoad, listenDrop } from './fileLoad';
// 서류철 클립 탭. 현재 탭은 기존 저장소에, 나머지는 IndexedDB의 tab:<id>에 보관합니다.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { SpecBadge } from './SpecPanel';
import * as db from './storage';
import { HomeBanner } from './HomeBanner';
import { HomeLogo } from './HomeLogo';
import { sampleDoc } from './types';
import { folderAutosave } from './FolderSave';
import type { Doc } from './types';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

// dirty: 마지막 저장 뒤 바뀜, fresh: 한 번도 저장하지 않은 새 작업
interface Tab { id: string; title: string; dirty?: boolean; fresh?: boolean; hidden?: boolean }
interface Saved { doc: Doc; images: [string, Blob][]; sel?: any; zoom: number }
interface Index { open: Tab[]; recent: Tab[]; active: string }
let opener: ((doc: Doc, images: [string, Blob][]) => Promise<void>) | null = null;
export const openInNewTab = (doc: Doc, images: [string, Blob][]) => opener ? opener(doc, images) : Promise.reject(new Error('탭 준비 전'));
const label = (d: Doc) => `${d.title} · ${d.episode}${/^\d+$/.test(d.episode) ? '회' : ''}`;

let tabCount = 0;
export const openTabCount = () => tabCount;

export function TabBar({ onTabs }: { onTabs: (activeId: string, empty: boolean) => void }) {
  const s = useStudio();
  const latest = useRef(s);
  latest.current = s;
  const [index, setIndex] = useState<Index | null>(null);
  const [busy, setBusy] = useState(false);
  const [home, setHome] = useState(true); // 새 창은 항상 시작 홈부터
  const file = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null); // 이름을 바꾸는 탭 id
  const [closing, setClosing] = useState<Tab | null>(null); // 저장 여부를 묻는 탭
  const seen = useRef(0);

  useEffect(() => {
    if (!s.loaded) return;
    void (async () => {
      const id = crypto.randomUUID();
      const list = (await db.loadMeta<Index>('tabs')) ?? { open: [{ id, title: label(latest.current.doc) }], recent: [], active: id };
      // 저장본이 없는 기존 탭은 지금 상태를 저장본으로 삼습니다.
      for (const t of list.open) {
        if (await db.loadMeta<Saved>(`saved:${t.id}`)) continue;
        const data = t.id === list.active ? await snapshot() : await db.loadMeta<Saved>(`tab:${t.id}`);
        if (data) await db.saveMeta(`saved:${t.id}`, data);
      }
      // 아무것도 하지 않고 끝낸 새 작업은 다시 열지 않고 버립니다.
      const empty = new Set(list.open.filter((t) => t.fresh && !t.dirty).map((t) => t.id));
      let next = list;
      if (empty.size) {
        const open = list.open.filter((t) => !empty.has(t.id));
        let active = list.active;
        if (empty.has(active)) {
          active = open[0]?.id ?? '';
          const data = active ? await db.loadMeta<Saved>(`tab:${active}`) : undefined;
          if (data) await show(data); else if (active) active = list.active; // 보관본이 없으면 그대로 둡니다.
        }
        if (active !== list.active || !empty.has(list.active)) {
          for (const id of empty) { await db.saveMeta(`tab:${id}`, null); await db.saveMeta(`saved:${id}`, null); }
          next = { open, recent: list.recent.filter((t) => !empty.has(t.id)), active };
        }
      }
      seen.current = latest.current.edits;
      setIndex(next);
    })().catch((e) => { console.error(e); toast.error('작업 탭 목록을 불러오지 못했습니다.'); });
  }, [s.loaded]);
  // 원고나 그림이 바뀌면 현재 탭에 ● 표시
  useEffect(() => {
    if (!index || s.edits === seen.current) return;
    seen.current = s.edits;
    setIndex((v) => v && { ...v, open: v.open.map((t) => t.id === v.active ? { ...t, dirty: true } : t) });
  }, [s.edits, index]);
  useEffect(() => { if (index) onTabs(index.active, !index.open.length); }, [index?.active, index?.open.length, onTabs]);
  useEffect(() => { if (index) void db.saveMeta('tabs', index); }, [index]);

  // 탭마다 콘텐츠 분야를 기억하고, 9번 목록에서 고른 작품을 엽니다.
  useEffect(() => {
    if (!index?.active) return;
    try {
      const modes = JSON.parse(localStorage.getItem('tp.tabModes') ?? '{}');
      if (modes[index.active]) dispatchEvent(new CustomEvent('tp-mode', { detail: modes[index.active] }));
      else localStorage.setItem('tp.tabModes', JSON.stringify({ ...modes, [index.active]: JSON.parse(localStorage.getItem('tp.mode') ?? '"웹툰"') }));
    } catch { /* 저장 불가 */ }
  }, [index?.active]);
  const pickTab = useRef((_: string) => {});
  pickTab.current = (id) => { const tab = [...(index?.open ?? []), ...(index?.recent ?? [])].find((t) => t.id === id); if (tab) void activate(tab); };
  useEffect(() => { const on = (e: Event) => pickTab.current((e as CustomEvent<string>).detail); addEventListener('tp-tab-activate', on); return () => removeEventListener('tp-tab-activate', on); }, []);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (e) { console.error(e); toast.error('작업 탭을 처리하지 못했습니다. 탭은 그대로 둡니다.'); }
    finally { setBusy(false); }
  };
  // 현재 탭을 보관합니다. 실패하면 예외를 던져 전환하지 않습니다.
  const snapshot = async (): Promise<Saved> => {
    const { doc, layers, sel, zoom, saveNow } = latest.current;
    await saveNow();
    const images: [string, Blob][] = [];
    for (const [id, c] of layers) {
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('레이어 변환 실패');
      images.push([id, blob]);
    }
    return { doc, images, sel, zoom };
  };
  const stash = async () => {
    if (index?.active) await db.saveMeta(`tab:${index.active}`, await snapshot());
  };
  // 저장: 현재 상태를 저장본으로 남기고 ● 표시를 지웁니다.
  const save = () => run(async () => {
    if (!index?.active) return;
    const data = await snapshot();
    await folderAutosave?.();
    await db.saveMeta(`saved:${index.active}`, data);
    setIndex((v) => v && { ...v, open: v.open.map((t) => t.id === v.active ? { ...t, title: label(data.doc), dirty: false, fresh: false } : t) });
    toast.success('작업을 저장했습니다.');
  });
  const show = async (data: Saved) => {
    await latest.current.openDoc(data.doc, data.images, data.sel);
    latest.current.setZoom(data.zoom);
  };
  const titled = (list: Index) => ({ ...list, open: list.open.map((t) => t.id === list.active ? { ...t, title: label(latest.current.doc) } : t) });

  const activate = (tab: Tab) => run(async () => {
    setHome(false);
    if (!index || tab.id === index.active) return;
    await stash();
    const data = await db.loadMeta<Saved>(`tab:${tab.id}`);
    if (!data) throw new Error('보관본 없음');
    if (!(await db.loadMeta<Saved>(`saved:${tab.id}`))) await db.saveMeta(`saved:${tab.id}`, data);
    const base = titled(index);
    await show(data);
    setIndex({ open: base.open.some((t) => t.id === tab.id) ? base.open : [...base.open, { ...tab, hidden: false }], recent: base.recent.filter((t) => t.id !== tab.id), active: tab.id });
  });
  const add = async (doc: Doc, images: [string, Blob][], fresh = false) => {
    if (!index) throw new Error('탭 준비 전');
    await stash();
    const names = [...index.open, ...index.recent].map((t) => t.title);
    let title = doc.title;
    for (let n = 2; names.includes(label({ ...doc, title })); n++) title = `${doc.title} ${n}`;
    const next = { ...doc, title };
    const id = crypto.randomUUID();
    const base = titled(index);
    await db.saveMeta(`saved:${id}`, { doc: next, images, zoom: 0.55 } satisfies Saved);
    await show({ doc: next, images, zoom: 0.55 });
    setIndex({ ...base, open: [...base.open, { id, title: label(next), fresh }], active: id });
    setHome(false);
  };
  opener = index ? add : null;

  const close = (tab: Tab, choice?: 'save' | 'discard') => run(async () => {
    if (!index) return;
    const active = tab.id === index.active;
    if (active) await latest.current.saveNow();
    if (choice === 'save') {
      const data = active ? await snapshot() : await db.loadMeta<Saved>(`tab:${tab.id}`);
      if (!data) throw new Error('보관본 없음');
      if (active) await folderAutosave?.();
      await db.saveMeta(`saved:${tab.id}`, data);
      await db.saveMeta(`tab:${tab.id}`, data);
    } else if (choice === 'discard') {
      // 마지막 저장 상태로 되돌립니다. 저장한 적 없는 새 작업은 버립니다.
      await db.saveMeta(`tab:${tab.id}`, tab.fresh ? null : (await db.loadMeta<Saved>(`saved:${tab.id}`)) ?? null);
      if (tab.fresh) await db.saveMeta(`saved:${tab.id}`, null);
    } else if (active) await stash();
    const base = titled(index);
    const found = base.open.find((t) => t.id === tab.id)!;
    const open = base.open.filter((t) => t.id !== tab.id);
    let next = base.active;
    if (active) {
      next = open[0]?.id ?? '';
      const data = next ? await db.loadMeta<Saved>(`tab:${next}`) : undefined;
      if (data) await show(data); else if (next) throw new Error('보관본 없음');
    }
    const closed = { id: found.id, title: choice === 'discard' ? tab.title : found.title };
    setIndex({ open, recent: tab.fresh && choice !== 'save' ? base.recent : [closed, ...base.recent], active: next });
  });
  const requestClose = (tab: Tab) => { if (tab.dirty) setClosing(tab); else void close(tab); };
  const answer = (choice: 'save' | 'discard') => { const tab = closing; setClosing(null); if (tab) void close(tab, choice); };

  // 상단 [작업 종료] 버튼과 Ctrl+S
  const commands = useRef({ save: () => {}, closeCurrent: () => {} });
  commands.current = {
    save: () => void save(),
    closeCurrent: () => { const tab = index?.open.find((t) => t.id === index.active); if (tab) requestClose(tab); },
  };
  useEffect(() => {
    const onSave = () => commands.current.save();
    const onClose = () => commands.current.closeCurrent();
    addEventListener('tp-tab-save', onSave);
    addEventListener('tp-tab-close', onClose);
    return () => { removeEventListener('tp-tab-save', onSave); removeEventListener('tp-tab-close', onClose); };
  }, []);

  const blank = () => run(async () => {
    const d = sampleDoc();
    const scene = d.scenes[0]!;
    const cut = scene.cuts[0]!;
    dispatchEvent(new Event('tp-new-work'));
    await add({ ...d, title: '새 작업', episode: '1', story: '', scenes: [{ ...scene, name: '장면 1', cuts: [{ ...cut, name: '컷 1', bubbles: [] }] }] }, [], true);
  });
  const extra = useRef({ blank, open: () => file.current?.click() });
  extra.current.blank = blank;
  useEffect(() => { const n = () => void extra.current.blank(), o = () => extra.current.open(); addEventListener('tp-tab-new', n); addEventListener('tp-tab-open', o); return () => { removeEventListener('tp-tab-new', n); removeEventListener('tp-tab-open', o); }; }, []);
  const load = (f?: File) => f && run(async () => {
    // 이미지·PSD 등은 공용 불러오기로, 작업 파일은 아래에서 새 탭으로 엽니다.
    if (!/\.(toon|toonpro)$/i.test(f.name)) { setHome(false); return handleFileLoad(f); }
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

  tabCount = index?.open.length ?? 0;
  useEffect(() => listenDrop(), []);

  if (!index) return null;
  return <div style={{ position: 'relative' }}>
    <div role="tablist" className="clips">
      {index.open.map((t) => <div key={t.id} className={'clip' + (t.id === index.active ? ' on' : '')}>
        {t.id === index.active && <SpecBadge />}
        {editing === t.id && t.id === index.active
          ? <input autoFocus aria-label="작품 이름" defaultValue={s.doc.title} maxLength={60} style={{ width: 160, background: 'transparent', color: 'inherit' }} onFocus={(e) => e.target.select()} onBlur={(e) => rename(e.target.value)}
              onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = s.doc.title; e.currentTarget.blur(); } }} />
          : <button role="tab" aria-selected={t.id === index.active} disabled={busy} title="더블클릭하면 이름 변경" onDoubleClick={() => t.id === index.active && setEditing(t.id)} onClick={() => void activate(t)}>{t.id === index.active ? label(s.doc) : t.title}{t.dirty && <span className="clip-dot" aria-label="저장 안 됨">●</span>}</button>}
        <button className="clip-x" aria-label={`${t.title} 닫기`} disabled={busy} onClick={() => requestClose(t)}>×</button>
      </div>)}
      <button className="clip" disabled={busy} onClick={() => void blank()}>＋ 새 작업</button>
      <button className="clip" disabled={busy} onClick={() => file.current?.click()}>📂 불러오기</button>
      {index.open.length > 0 && <button className="clip clip-save" disabled={busy} title="Ctrl+S" onClick={() => void save()}>💾 저장</button>}
      <input ref={file} type="file" accept={ACCEPT + ',.toonpro'} hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {(home || !index.open.length) && <div className="welcome">
      <HomeLogo />
      <h2 className="sr-only">ToonPro</h2>
      <div className="launch">
        <button disabled={busy} onClick={() => void blank()}><span>✨</span>새 작품 시작하기</button>
        <button disabled={busy} onClick={() => file.current?.click()}><span>📂</span>내 컴퓨터에서 원고 불러오기</button>
        {index.open.length > 0 && <button disabled={busy} onClick={() => setHome(false)}><span>▶</span>이어서 작업하기</button>}
      </div>
      <section className="recent" aria-label="최근 작업 열기">
        <h3>최근 작업 열기</h3>
        {index.recent.some((t) => !t.hidden)
          // 목록에서만 숨깁니다. 원고 파일과 보관본은 그대로이고, 같은 이름의 새 작업이 덮어쓰지 않습니다.
          ? index.recent.filter((t) => !t.hidden).slice(0, 8).map((t) => <div key={t.id} className="recent-row">
              <button disabled={busy} onClick={() => void activate(t)}>📁 {t.title}</button>
              <button aria-label={`${t.title} 목록에서 지우기`} title="목록에서만 지우기" onClick={() => setIndex((v) => v && { ...v, recent: v.recent.map((x) => (x.id === t.id ? { ...x, hidden: true } : x)) })}>✕</button>
            </div>)
          : <p>닫은 작업이 여기에 표시됩니다.</p>}
      </section>
      <HomeBanner />
      <p className="brand-sign">© 2026 <b>StudioBalgum</b>. All rights reserved.</p>
    </div>}
    <AlertDialog open={!!closing} onOpenChange={(v) => { if (!v) setClosing(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>변경 사항을 저장하고 종료하시겠습니까?</AlertDialogTitle>
          <AlertDialogDescription>{closing?.title} — 저장하지 않으면 마지막 저장 뒤의 변경이 사라집니다.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>취소</AlertDialogCancel>
          <Button variant="outline" onClick={() => answer('discard')}>저장 안 함</Button>
          <Button onClick={() => answer('save')}>저장 후 종료</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
