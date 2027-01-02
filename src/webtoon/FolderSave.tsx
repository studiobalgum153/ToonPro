// 내 컴퓨터의 [지정 경로]/toonpro/작품명/N회 폴더에 저장하고 불러옵니다. 서버를 쓰지 않습니다.
import { bridged, connectBridge, rpc, writeLocal } from './bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import * as db from './storage';
import { flatten } from './files';

type Dir = any; // File System Access API 핸들 (Chrome, Edge, Electron)
const clean = (v: string) => v.replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+|[. ]+$/g, '').trim() || '제목없음';
const sub = async (d: Dir, name: string): Promise<Dir> => (d.bridge !== undefined ? { bridge: `${d.bridge}${name}/` } : d.getDirectoryHandle(name, { create: true }));
async function write(d: Dir, name: string, data: Blob | string) {
  if (d.bridge !== undefined) return void (await writeLocal(d.bridge + name, data));
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}
const toUrl = (c: HTMLCanvasElement) => c.toDataURL('image/png');

export let folderAutosave: (() => Promise<unknown>) | null = null;

export function FolderSave() {
  const s = useStudio();
  const latest = useRef(s);
  latest.current = s;
  const [root, setRoot] = useState<Dir>(null);
  const [ready, setReady] = useState(false); // 쓰기 권한 확인됨
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(false);
  const [failed, setFailed] = useState(''); // 폴더 저장 실패 원인 (자동 저장은 팝업 대신 버튼에 표시)

  useEffect(() => { void db.loadMeta<Dir>('folder').then(async (h) => {
    if (!h) return;
    setRoot(h);
    setReady(h.bridge !== undefined || (await h.queryPermission({ mode: 'readwrite' })) === 'granted');
  }); }, []);

  const save = useCallback((file: 'project' | 'autosave', dir: Dir = root) => {
    const job = async () => {
      const { doc, layers, saveNow } = latest.current;
      await saveNow();
      const work = await sub(await sub(dir, 'toonpro'), clean(doc.title));
      const lib = await sub(work, '_에셋_라이브러리');
      // 캐릭터 마스터 DB와 프리셋도 함께 저장합니다.
      const local = Object.fromEntries(['tp.recipes', 'tp.items', 'toonpro.myPresets'].map((k) => [k, localStorage.getItem(k)]));
      await write(lib, 'library.json', JSON.stringify({ sources: await db.loadMeta(`sources:${doc.title}`), local }));
      const ep = await sub(work, clean(/^\d+$/.test(doc.episode) ? `${doc.episode}회` : doc.episode));
      await sub(ep, '01_원본_데생');
      const out = await sub(ep, '02_출력_원고');
      const cuts = doc.scenes.flatMap((sc) => sc.cuts);
      const images: Record<string, string> = {};
      for (const n of cuts.flatMap((c) => c.nodes)) {
        const c = layers.get(n.id);
        if (c) images[n.id] = toUrl(c);
      }
      await write(ep, `${file}.toon`, JSON.stringify({ app: 'toonpro', doc, images }));
      if (file === 'project') for (const [i, cut] of cuts.entries()) {
        const blob = await new Promise<Blob | null>((ok) => flatten(cut, layers).toBlob(ok, 'image/png'));
        if (blob) await write(out, `${String(i + 1).padStart(3, '0')}.png`, blob);
      }
      pending.current = false;
      setFailed('');
    };
    const next = queue.current.then(job);
    queue.current = next.catch((e) => {
      console.error(e);
      const why = `${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? e}`.trim();
      setFailed(why);
      // 직접 누른 저장만 팝업으로 알립니다.
      if (file === 'project') toast.error('폴더에 저장하지 못했습니다.', { id: 'folder-save', description: why });
    });
    return next;
  }, [root]);

  folderAutosave = ready ? () => save('autosave') : null;

  // 작업이 바뀌면 3초 뒤 autosave.toon 갱신
  useEffect(() => {
    if (!ready || !s.loaded || !s.edits) return; // 아무것도 바꾸지 않았으면 저장하지 않습니다.
    pending.current = true;
    const t = setTimeout(() => void save('autosave').catch(() => {}), 3000);
    return () => clearTimeout(t);
  }, [s.doc, s.versions, s.loaded, ready, save]);

  // 창 종료: Electron은 저장이 끝난 뒤 닫고, 브라우저는 저장 전이면 경고합니다.
  useEffect(() => {
    const flush = () => (ready && latest.current.edits ? save('autosave') : latest.current.saveNow());
    const warn = (e: BeforeUnloadEvent) => { if (pending.current || latest.current.saveState === 'dirty') { void flush(); e.preventDefault(); } };
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const off = (window as any).webtoon?.onClose?.(flush);
    if (!(window as any).webtoon) addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', hide);
    return () => { off?.(); removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hide); };
  }, [ready, save]);

  const connect = async () => {
    try {
      await connectBridge();
      let dir = bridged() ? { bridge: '', name: '내 문서' } : root;
      if (!bridged() && (!dir || ready)) dir = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      else if (!bridged() && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
      await db.saveMeta('folder', dir);
      setRoot(dir); setReady(true);
      await save('project', dir);
      toast.success(`${dir.name}/toonpro 에 저장했습니다.`);
    } catch (e: any) { if (e?.name !== 'AbortError') toast.error('이 환경에서는 폴더 저장을 쓸 수 없습니다. Chrome 또는 Edge를 사용하세요.'); }
  };

  const style = { padding: '6px 10px', border: '1px solid currentColor', borderRadius: 6, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' } as const;
  return <div style={{ position: 'fixed', left: 120, top: 3, zIndex: 40, display: 'flex', gap: 6 }} className="folder-save bg-background text-foreground">
    <button style={failed ? { ...style, color: '#f59e0b' } : style} title={failed ? `폴더 저장 실패: ${failed}` : undefined} onClick={() => void connect()}>{failed ? '⚠️ 폴더 저장 안 됨' : ready ? '📁 폴더에 저장' : root ? '📁 폴더 다시 연결' : '📁 저장 폴더 지정'}</button>
    {root?.bridge !== undefined && <button style={style} onClick={() => { const d = latest.current.doc; void rpc('fs:open', `toonpro/${clean(d.title)}`).catch(() => toast.error('연결 도우미를 실행해 주세요.')); }}>폴더 열기</button>}
  </div>;
}
