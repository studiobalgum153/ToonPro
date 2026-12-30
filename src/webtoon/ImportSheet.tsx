import { report, runTask } from './taskMonitor';
// 기존 원고·데생 불러오기: 칸 감지 → 확인·보정 → 원본/작업 레이어 생성
import { useRef, useState, type PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { openInNewTab } from './TabBar';
import { useStudio } from './store';
import { importedToNodes, readPsdFile } from './files';
import { detectPanels, type Rect } from './detect';
import { H, W, uid, makeTarget, type Cut, type Point } from './types';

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

/** 칸 안쪽만 옮기고, 선만 남기는 경우 흰 종이를 투명하게 만듭니다. */
function extract(page: HTMLCanvasElement, rects: Rect[], lineOnly: boolean) {
  const out = blank();
  const x = out.getContext('2d', { willReadFrequently: true })!;
  const trim = 7; // 손으로 그은 원래 테두리를 덜어 냅니다.
  for (const r of rects) if (r.w > trim * 2 && r.h > trim * 2) x.drawImage(page, r.x + trim, r.y + trim, r.w - trim * 2, r.h - trim * 2, r.x + trim, r.y + trim, r.w - trim * 2, r.h - trim * 2);
  if (lineOnly) {
    const data = x.getImageData(0, 0, W, H);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      d[i + 3] = d[i + 3]! && lum < 235 ? Math.min(255, (255 - lum) * 1.25) : 0;
      d[i] = d[i + 1] = d[i + 2] = 20;
    }
    x.putImageData(data, 0, 0);
  }
  return out;
}

export function ImportSheet() {
  const s = useStudio();
  const [draft, setDraft] = useState<{ page: HTMLCanvasElement; url: string; rects: Rect[]; name: string } | null>(null);
  const [lineOnly, setLineOnly] = useState(true);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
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
  const build = () => {
    if (!draft) return null;
    const origin = importedToNodes('원본', [{ group: '원본', name: '원본 그림', canvas: extract(draft.page, draft.rects, lineOnly) }]);
    const work = importedToNodes('작업', [{ group: '작업', name: '밑색', canvas: blank() }, { group: '작업', name: '선화', canvas: blank() }]);
    const cut: Cut = {
      id: uid('cut'), name: draft.name, done: false, bubbles: [],
      nodes: [...origin.nodes, ...work.nodes, ...makeTarget('dialogue', '대사')],
      panels: draft.rects.map((r): Point[] => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]),
      frame: { width: 5, color: '#111111', line: 'solid', gap: 20, margin: 20 },
    };
    return { cut, canvases: [...origin.canvases, ...work.canvases] };
  };
  const make = () => {
    if (!s.scene || !draft?.rects.length) return;
    const made = build()!;
    const { cut } = made;
    const sceneId = s.scene.id;
    s.updateDoc('원고 불러오기', (d) => ({ ...d, scenes: d.scenes.map((sc) => (sc.id === sceneId ? { ...sc, cuts: [...sc.cuts, cut] } : sc)) }));
    for (const [id, c] of made.canvases) { s.layers.set(id, c); s.touch(cut.id, id); }
    s.selectCut(cut.id);
    setDraft(null);
  };
  // 현재 회차는 그대로 두고, 불러온 원고만 담은 새 탭을 만듭니다.
  const makeTab = async () => {
    if (!s.scene || !draft?.rects.length || busy) return;
    setBusy(true);
    try {
      const { cut, canvases } = build()!;
      const images: [string, Blob][] = [];
      for (const [id, c] of canvases) images.push([id, await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('레이어 변환 실패'))), 'image/png'))]);
      await openInNewTab({ ...s.doc, title: draft.name, story: '', scenes: [{ ...s.scene, id: uid('scene'), name: '장면 1', cuts: [cut] }] }, images);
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
  // 창 크기가 달라져도 좌표가 어긋나지 않게 SVG 변환 행렬을 씁니다.
  const at = (e: RPE<SVGSVGElement>) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse()); return { x: Math.round(Math.max(0, Math.min(W, p.x))), y: Math.round(Math.max(0, Math.min(H, p.y))) }; };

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
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full min-w-0 flex-1" style={{ touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setStart(at(e)); }}
        onPointerUp={(e) => {
          if (!start) return;
          const p = at(e);
          const r = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
          setStart(null);
          const hit = draft.rects.findIndex((q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h);
          if (r.w > 30 && r.h > 30) setDraft({ ...draft, rects: [...draft.rects, r] });
          else if (hit >= 0) setDraft({ ...draft, rects: draft.rects.filter((_, i) => i !== hit) });
        }}>
        <image href={draft.url} width={W} height={H} />
        {draft.rects.map((r, i) => <g key={i}><rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#b8944f33" stroke="#b8944f" strokeWidth="5" /><text x={r.x + 12} y={r.y + 40} fontSize="36" fill="#8a6a2a">{i + 1}</text></g>)}
      </svg>
      <div className="w-[280px] shrink-0 space-y-2 overflow-y-auto break-keep rounded-md border bg-card p-3">
        <div>드래그하면 칸을 추가하고, 칸을 누르면 지웁니다.</div>
        <label className="flex gap-2"><input type="checkbox" checked={lineOnly} onChange={(e) => setLineOnly(e.target.checked)} />선만 추출(흑백 원고·데생)</label>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft({ ...draft, rects: [{ x: 20, y: 20, w: W - 40, h: H - 40 }] })}>전체를 한 칸으로</button>
        <button className="w-full rounded-md border border-primary py-2 font-bold" disabled={!draft.rects.length || busy} onClick={make}>확정하고 레이어 만들기</button>
        <button className="w-full rounded-md border py-1" disabled={!draft.rects.length || busy} onClick={() => void makeTab()}>새 탭으로 분리하여 열기</button>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft(null)}>취소</button>
      </div>
      </div>
    </div>, document.body)}
  </>;
}
