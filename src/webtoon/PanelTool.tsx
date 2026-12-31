// 자유 컷 분할: 원본 레이어는 지우지 않고 칸 모양으로 가립니다(비파괴 마스크).
import { useState, useSyncExternalStore, type PointerEvent as RPE } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { H, W, type Frame, type Point } from './types';

type Mode = 'off' | 'split' | 'merge' | 'shape';
let tool: { mode: Mode; frame: Frame } = { mode: 'off', frame: { width: 6, color: '#111111', line: 'solid', gap: 20, margin: 20 } };
const subs = new Set<() => void>();
const set = (p: Partial<typeof tool>) => { tool = { ...tool, ...p }; subs.forEach((f) => f()); };
const useTool = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => tool, () => tool);

/** n·p <= c 인 쪽만 남깁니다. */
export function clipHalf(poly: Point[], n: Point, c: number): Point[] {
  const out: Point[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const da = n[0] * a[0] + n[1] * a[1] - c, db = n[0] * b[0] + n[1] * b[1] - c;
    if (da <= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return out;
}
const inside = (p: Point, poly: Point[]) => poly.reduce((hit, a, i) => {
  const b = poly[(i + 1) % poly.length]!;
  return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !hit : hit;
}, false);
/** 두 칸을 감싸는 볼록 다각형 */
function hull(points: Point[]) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point[]) => { const h: Point[] = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}
const page = (m: number): Point[] => [[m, m], [W - m, m], [W - m, H - m], [m, H - m]];

export function PanelOverlay() {
  const s = useStudio();
  const t = useTool();
  const [line, setLine] = useState<[Point, Point] | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [vertex, setVertex] = useState<{ panels: Point[][]; i: number; j: number } | null>(null);
  const cut = s.cut;
  if (!cut || t.mode === 'off') return null;
  const panels = vertex?.panels ?? cut.panels ?? [page(t.frame.margin)];
  const at = (e: RPE): Point => {
    const box = (e.currentTarget.closest('svg') as SVGSVGElement).parentElement!.getBoundingClientRect();
    const r = (-s.rotation * Math.PI) / 180;
    const sx = e.clientX - (box.left + box.width / 2), sy = e.clientY - (box.top + box.height / 2);
    let x = (sx * Math.cos(r) - sy * Math.sin(r)) / s.zoom;
    if (s.flip) x = -x;
    return [Math.max(0, Math.min(W, x + W / 2)), Math.max(0, Math.min(H, (sx * Math.sin(r) + sy * Math.cos(r)) / s.zoom + H / 2))];
  };
  const commit = (label: string, next: Point[][]) => s.updateCut(label, cut.id, (c) => ({ ...c, panels: next, frame: c.frame ?? t.frame }));
  const split = (a: Point, b: Point) => {
    let [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy);
    if (len < 30) return;
    if (Math.abs(dy) < Math.abs(dx) * 0.1) dy = 0; else if (Math.abs(dx) < Math.abs(dy) * 0.1) dx = 0; // 수평·수직 자동 맞춤
    const l = Math.hypot(dx, dy);
    const n: Point = [-dy / l, dx / l];
    const c = n[0] * a[0] + n[1] * a[1];
    const gap = (cut.frame ?? t.frame).gap / 2;
    let done = false;
    const next = panels.flatMap((poly) => {
      const crossed = Array.from({ length: 41 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 40, a[1] + ((b[1] - a[1]) * i) / 40] as Point).some((p) => inside(p, poly));
      if (!crossed) return [poly];
      const parts = [clipHalf(poly, n, c - gap), clipHalf(poly, [-n[0], -n[1]], -c - gap)];
      if (parts.some((p) => p.length < 3)) return [poly];
      done = true;
      return parts;
    });
    if (done) commit('컷 분할', next); else toast.info('칸 안쪽을 가로지르도록 선을 그어 주세요.');
  };
  const down = (e: RPE) => {
    e.stopPropagation(); e.preventDefault();
    const p = at(e);
    if (t.mode === 'split') { e.currentTarget.setPointerCapture(e.pointerId); setLine([p, p]); }
    if (t.mode === 'merge') {
      const i = panels.findIndex((poly) => inside(p, poly));
      if (i < 0) return;
      if (pick === null || pick === i) { setPick(pick === i ? null : i); return; }
      const joined = hull([...panels[pick]!, ...panels[i]!]);
      const rest = panels.filter((_, k) => k !== pick && k !== i);
      setPick(null);
      if (rest.some((poly) => inside([poly.reduce((a, q) => a + q[0], 0) / poly.length, poly.reduce((a, q) => a + q[1], 0) / poly.length], joined))) { toast.info('서로 붙어 있는 두 칸을 고르세요.'); return; }
      commit('컷 병합', [...rest, joined]);
    }
  };
  const move = (e: RPE) => {
    e.stopPropagation();
    if (line) setLine([line[0], at(e)]);
    if (vertex) { const p = at(e); setVertex({ ...vertex, panels: vertex.panels.map((poly, i) => (i === vertex.i ? poly.map((q, j) => (j === vertex.j ? p : q)) : poly)) }); }
  };
  const up = (e: RPE) => {
    e.stopPropagation();
    if (line) split(line[0], line[1]);
    if (vertex) commit('칸 변형', vertex.panels);
    setLine(null); setVertex(null);
  };
  return <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" style={{ touchAction: 'none', cursor: 'crosshair' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { setLine(null); setVertex(null); }}>
    {panels.map((poly, i) => <polygon key={i} points={poly.join(' ')} fill={pick === i ? '#b8944f55' : 'transparent'} stroke="#b8944f" strokeWidth="3" strokeDasharray="10 8" />)}
    {t.mode === 'shape' && panels.map((poly, i) => poly.map((p, j) => <circle key={`${i}-${j}`} cx={p[0]} cy={p[1]} r="14" fill="#b8944f" onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setVertex({ panels, i, j }); }} />))}
    {line && <line x1={line[0][0]} y1={line[0][1]} x2={line[1][0]} y2={line[1][1]} stroke="#e53935" strokeWidth="4" />}
  </svg>;
}

export function PanelButton() {
  const s = useStudio();
  const t = useTool();
  const cut = s.cut;
  const frame = cut?.frame ?? t.frame;
  const change = (p: Partial<Frame>) => { set({ frame: { ...frame, ...p } }); if (cut?.panels) s.updateCut('칸선 설정', cut.id, (c) => ({ ...c, frame: { ...frame, ...p } })); };
  return <>
    <button className={'plain-button ' + (t.mode !== 'off' ? 'active' : '')} onClick={() => set({ mode: t.mode === 'off' ? 'split' : 'off' })}>✂ 컷 분할</button>
    {t.mode !== 'off' && <div role="dialog" aria-label="컷 분할" className="fixed bottom-0 left-0 z-40 w-56 space-y-2 rounded-md border bg-card p-3 text-sm shadow-lg">
      <div className="flex gap-2">{([['split', '분할'], ['merge', '병합'], ['shape', '변형']] as const).map(([m, label]) => <button key={m} className={'flex-1 rounded-md border py-1 ' + (t.mode === m ? 'border-primary font-bold' : '')} onClick={() => set({ mode: m })}>{label}</button>)}</div>
      {([['칸선 두께', 'width', 0, 30], ['칸 사이 여백', 'gap', 0, 80], ['바깥 여백', 'margin', 0, 80]] as const).map(([label, k, min, max]) => <label key={k} className="block">{label} {frame[k]}<input type="range" min={min} max={max} className="w-full" value={frame[k]} onChange={(e) => change({ [k]: +e.target.value })} /></label>)}
      <label className="flex gap-2">색<input type="color" value={frame.color} onChange={(e) => change({ color: e.target.value })} /></label>
      <select aria-label="칸선 모양" className="w-full rounded-md border bg-card p-1" value={frame.line} onChange={(e) => change({ line: e.target.value as Frame['line'] })}><option value="solid">실선</option><option value="rough">거친 선</option><option value="double">이중선</option></select>
      <div>칸 사이 여백은 다음 분할부터, 바깥 여백은 첫 분할에 적용됩니다.</div>
      <button className="w-full rounded-md border py-1" onClick={() => cut && s.updateCut('분할 해제', cut.id, (c) => { const next = { ...c }; delete next.panels; return next; })}>분할 모두 해제</button>
      <button className="w-full rounded-md border py-1" onClick={() => set({ mode: 'off' })}>도구 닫기</button>
    </div>}
  </>;
}
