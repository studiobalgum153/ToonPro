import { report, runTask } from './taskMonitor';
// 기존 원고·데생 불러오기: 칸 감지 → 확인·보정 → 원본/작업 레이어 생성
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { openInNewTab } from './TabBar';
import { useStudio } from './store';
import { readPsdFile } from './files';
import { splitCuts, type Split } from './splitCuts';
import { RectEditor } from './RectEditor';
import { detectPanels, type Rect } from './detect';
import { H, W, uid } from './types';

const blank = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

/** 파일을 800×1200 흰 종이에 비율대로 올립니다. */
async function toPage(file: File) {
  const page = blank();
  const x = page.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, W, H);
  if (/\.psd$/i.test(file.name)) {
    for (const item of await readPsdFile(file)) x.drawImage(item.canvas, 0, 0);
  } else {
    const img = await createImageBitmap(file);
    const k = Math.min(W / img.width, H / img.height);
    x.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  }
  return page;
}

/** 아무것도 그리지 않은 빈 컷은 불러올 때 치웁니다. */
const inked = (c?: HTMLCanvasElement) => !!c && c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);

export function ImportSheet() {
  const s = useStudio();
  const [draft, setDraft] = useState<{ page: HTMLCanvasElement; url: string; rects: Rect[]; name: string } | null>(null);
  const [lineOnly, setLineOnly] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const source = s.cut?.nodes.find((n) => n.kind === 'layer' && n.name === '원본 그림');

  const load = async (file: File) => {
    const step = async (text: string, pct: number) => { report(text, pct); await new Promise((r) => setTimeout(r, 30)); };
    try {
      await runTask('원고 불러오기', async () => {
      await step('파일 읽는 중...', 10);
      const page = await toPage(file);
      await step('컷 영역 분석 중...', 50);
      const d = page.getContext('2d')!.getImageData(0, 0, W, H).data;
      const ink = new Uint8Array(W * H);
      for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114 < 190 ? 1 : 0;
      const rects = detectPanels(ink, W, H);
      setDraft({ page, url: page.toDataURL(), rects, name: file.name.replace(/\.\w+$/, '') });
      }).catch(() => {});
    } catch { toast.error('파일을 읽을 수 없습니다.'); }
  };
  const [pos, setPos] = useState({ x: 80, y: 90 });
  const [busy, setBusy] = useState(false);
  const grab = useRef<{ x: number; y: number } | null>(null);
  const [split, setSplit] = useState<Split>({ line: false, bubble: false, person: false, back: false });
  const make = () => {
    if (!s.scene || !draft?.rects.length) return;
    const made = splitCuts(draft.page, draft.rects, draft.name, lineOnly, split);
    const sceneId = s.scene.id;
    for (const m of made) for (const [id, c] of m.canvases) s.layers.set(id, c);
    s.updateDoc('원고 불러오기', (d) => ({ ...d, scenes: d.scenes.map((sc) => (sc.id === sceneId ? { ...sc, cuts: [...sc.cuts.filter((c) => c.note || c.bubbles.length || c.nodes.some((n) => ['원본 그림', 'AI 그림'].includes(n.name) || inked(s.layers.get(n.id)))), ...made.map((m) => m.cut)] } : sc)) }));
    for (const m of made) for (const [id] of m.canvases) s.touch(m.cut.id, id);
    s.selectCut(made[0]!.cut.id);
    setDraft(null);
    toast.success(`컷 ${made.length}개를 만들었습니다.`);
  };
  // 현재 회차는 그대로 두고, 불러온 원고만 담은 새 탭을 만듭니다.
  const makeTab = async () => {
    if (!s.scene || !draft?.rects.length || busy) return;
    setBusy(true);
    try {
      const made = splitCuts(draft.page, draft.rects, draft.name, lineOnly, split);
      const images: [string, Blob][] = [];
      for (const [id, c] of made.flatMap((m) => m.canvases)) images.push([id, await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('레이어 변환 실패'))), 'image/png'))]);
      await openInNewTab({ ...s.doc, title: draft.name, story: '', scenes: [{ ...s.scene, id: uid('scene'), name: '장면 1', cuts: made.map((m) => m.cut) }] }, images);
      setDraft(null);
    } catch { toast.error('새 탭을 만들지 못했습니다. 현재 작업은 그대로입니다.'); }
    finally { setBusy(false); }
  };
  const tint = (color: string) => {
    if (!s.cut || !source) return;
    const c = s.layers.get(source.id);
    if (!c) return;
    s.recordPixels('밑그림 색', s.cut.id, source.id);
    const x = c.getContext('2d')!;
    x.save(); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, W, H); x.restore();
    s.touch(s.cut.id, source.id);
  };
  return <>
    <button className="plain-button" onClick={() => input.current?.click()}>📂 원고·데생 불러오기</button>
    <input ref={input} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,.psd" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
    {source && lineOnly && <span className="flex gap-2 text-sm">밑그림 <button onClick={() => tint('#141414')}>검정</button><button onClick={() => tint('#3a6ea5')}>파랑</button><button onClick={() => tint('#8a8a8a')}>회색</button></span>}
    {draft && createPortal(<div role="dialog" aria-label="컷 영역 확인" className="fixed z-40 flex flex-col overflow-hidden rounded-lg border bg-desk text-sm shadow-2xl"
      style={{ left: pos.x, top: pos.y, width: 'min(900px, 90vw)', height: '75vh', minWidth: 'min(560px, 100vw)', minHeight: 360, maxWidth: '100vw', maxHeight: '100vh', resize: 'both' }}>
      <div className="flex shrink-0 cursor-move select-none justify-between border-b bg-card px-3 py-2 font-bold" style={{ touchAction: 'none' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); grab.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; }}
        onPointerMove={(e) => { const g = grab.current; if (g) setPos({ x: Math.max(0, Math.min(innerWidth - 120, e.clientX - g.x)), y: Math.max(0, Math.min(innerHeight - 40, e.clientY - g.y)) }); }}
        onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }}>
        컷 영역 확인 · {draft.rects.length}칸
      </div>
      <div className="flex min-h-0 flex-1 gap-3 p-3">
      <RectEditor url={draft.url} rects={draft.rects} onChange={(rects) => setDraft({ ...draft, rects })} />
      <div className="w-[280px] shrink-0 space-y-2 overflow-y-auto break-keep rounded-md border bg-card p-3">
        <div>빈 곳을 끌면 칸 추가, 상자를 끌면 이동, 점을 끌면 크기 조절, ×나 Delete로 삭제합니다.</div>
        <label className="flex gap-2"><input type="checkbox" checked={lineOnly} onChange={(e) => setLineOnly(e.target.checked)} />선만 추출(흑백 원고·데생)</label>
        <fieldset className="rounded-md border p-2"><legend>레이어 자동 분리</legend>
          {([['line', '선화'], ['bubble', '말풍선 (추정)'], ['back', '배경 (빈 레이어)'], ['person', '인물 (빈 레이어)']] as const).map(([k, name]) => <label key={k} className="flex gap-2"><input type="checkbox" checked={split[k]} onChange={(e) => setSplit({ ...split, [k]: e.target.checked })} />{name}</label>)}
        </fieldset>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft({ ...draft, rects: [{ x: 20, y: 20, w: W - 40, h: H - 40 }] })}>전체를 한 칸으로</button>
        <button className="w-full rounded-md border border-primary py-2 font-bold" disabled={!draft.rects.length || busy} onClick={make}>확정하고 레이어 만들기</button>
        <button className="w-full rounded-md border py-1" disabled={!draft.rects.length || busy} onClick={() => void makeTab()}>새 탭으로 분리하여 열기</button>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft(null)}>취소</button>
      </div>
      </div>
    </div>, document.body)}
  </>;
}
