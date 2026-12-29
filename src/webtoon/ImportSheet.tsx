import { openInNewTab } from './TabBar';
// 기존 원고·데생 불러오기: 칸 감지 → 확인·보정 → 원본/작업 레이어 생성
import { useRef, useState, type PointerEvent as RPE } from 'react';
import { toast } from 'sonner';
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
    try {
      const page = await toPage(file);
      const d = page.getContext('2d')!.getImageData(0, 0, W, H).data;
      const ink = new Uint8Array(W * H);
      for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114 < 190 ? 1 : 0;
      const rects = detectPanels(ink, W, H);
      setDraft({ page, url: page.toDataURL(), rects, name: file.name.replace(/\.\w+$/, '') });
    } catch { toast.error('파일을 읽을 수 없습니다. JPG, PNG, WebP, PSD를 사용해 주세요.'); }
  };
  const make = () => {
    if (!draft || !s.scene || !draft.rects.length) return;
    const origin = importedToNodes('원본', [{ group: '원본', name: '원본 그림', canvas: extract(draft.page, draft.rects, lineOnly) }]);
    const work = importedToNodes('작업', [{ group: '작업', name: '밑색', canvas: blank() }, { group: '작업', name: '선화', canvas: blank() }]);
    const cut: Cut = {
      id: uid('cut'), name: draft.name, done: false, bubbles: [],
      nodes: [...origin.nodes, ...work.nodes, ...makeTarget('dialogue', '대사')],
      panels: draft.rects.map((r): Point[] => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]),
      frame: { width: 5, color: '#111111', line: 'solid', gap: 20, margin: 20 },
    };
    void (async () => {
      const images = await Promise.all([...origin.canvases, ...work.canvases].map(([id, c]) => new Promise<[string, Blob]>((ok, no) => c.toBlob((b) => (b ? ok([id, b]) : no(new Error('변환 실패'))), 'image/png'))));
      await openInNewTab({ version: 1, title: draft.name, episode: '1', deadline: null, scenes: [{ id: uid('scene'), name: '장면 1', cuts: [cut] }] }, images);
      setDraft(null);
    })().catch(() => toast.error('새 탭을 만들지 못했습니다.'));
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
  const at = (e: RPE) => { const b = e.currentTarget.getBoundingClientRect(); return { x: Math.round(Math.max(0, Math.min(W, ((e.clientX - b.left) / b.width) * W))), y: Math.round(Math.max(0, Math.min(H, ((e.clientY - b.top) / b.height) * H))) }; };

  return <>
    <button className="plain-button" onClick={() => input.current?.click()}>📂 원고·데생 불러오기</button>
    <input ref={input} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,.psd" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
    {source && lineOnly && <span className="flex gap-2 text-sm">밑그림 <button onClick={() => tint('#141414')}>검정</button><button onClick={() => tint('#3a6ea5')}>파랑</button><button onClick={() => tint('#8a8a8a')}>회색</button></span>}
    {draft && <div role="dialog" aria-label="컷 영역 확인" className="fixed inset-0 z-40 flex gap-3 overflow-auto bg-desk p-3 text-sm">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-full bg-white" style={{ aspectRatio: '2/3', touchAction: 'none', cursor: 'crosshair' }}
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
      <div className="w-56 shrink-0 space-y-2 rounded-md border bg-card p-3">
        <b>컷 영역 확인 · {draft.rects.length}칸</b>
        <div>드래그하면 칸을 추가하고, 칸을 누르면 지웁니다.</div>
        <label className="flex gap-2"><input type="checkbox" checked={lineOnly} onChange={(e) => setLineOnly(e.target.checked)} />선만 추출(흑백 원고·데생)</label>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft({ ...draft, rects: [{ x: 20, y: 20, w: W - 40, h: H - 40 }] })}>전체를 한 칸으로</button>
        <button className="w-full rounded-md border border-primary py-2 font-bold" disabled={!draft.rects.length} onClick={make}>확정하고 레이어 만들기</button>
        <button className="w-full rounded-md border py-1" onClick={() => setDraft(null)}>취소</button>
      </div>
    </div>}
  </>;
}
