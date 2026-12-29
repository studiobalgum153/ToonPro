// 선택·이동(칸과 그 안의 그림)과 마법봉(현재 레이어의 이어진 색 영역 선택).
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPE } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { H, W, type Point } from './types';

type Mode = 'off' | 'move' | 'wand';
let mode: Mode = 'off';
const subs = new Set<() => void>();
const setMode = (m: Mode) => { mode = m; subs.forEach((f) => f()); };
const useMode = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => mode, () => mode);
const make = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
const g = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** mask 영역의 픽셀만 (dx,dy)만큼 옮깁니다. */
function shift(layer: HTMLCanvasElement, mask: HTMLCanvasElement, dx: number, dy: number) {
  const piece = make(), p = g(piece), c = g(layer);
  p.drawImage(layer, 0, 0);
  p.globalCompositeOperation = 'destination-in';
  p.drawImage(mask, 0, 0);
  c.save(); c.globalCompositeOperation = 'destination-out'; c.drawImage(mask, 0, 0); c.restore();
  c.drawImage(piece, dx, dy);
}
function polyMask(poly: Point[]) {
  const m = make(), c = g(m);
  c.beginPath(); poly.forEach(([x, y]) => c.lineTo(x, y)); c.fill();
  return m;
}
function wandMask(layer: HTMLCanvasElement, x: number, y: number, tol: number) {
  const src = g(layer).getImageData(0, 0, W, H).data, out = new ImageData(W, H);
  const at = (y * W + x) * 4, seed = [0, 1, 2, 3].map((k) => src[at + k]!);
  const seen = new Uint8Array(W * H), stack = [y * W + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i]) continue;
    seen[i] = 1;
    const o = i * 4;
    const same = seed[3]! < 8 ? src[o + 3]! <= tol : seed.every((v, k) => Math.abs(src[o + k]! - v) <= tol);
    if (!same) continue;
    out.data.set([99, 102, 241, 255], o);
    if (i % W) stack.push(i - 1);
    if (i % W < W - 1) stack.push(i + 1);
    if (i >= W) stack.push(i - W);
    if (i < W * (H - 1)) stack.push(i + W);
  }
  const m = make(); g(m).putImageData(out, 0, 0);
  return m;
}

export function SelectButtons() {
  const m = useMode();
  return <>{([['move', '↖ 선택·이동'], ['wand', '🪄 마법봉']] as const).map(([id, name]) =>
    <button key={id} type="button" className={'plain-button' + (m === id ? ' chip on' : '')} aria-pressed={m === id} onClick={() => setMode(m === id ? 'off' : id)}>{name}</button>)}</>;
}

export function SelectOverlay() {
  const s = useStudio();
  const m = useMode();
  const view = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<HTMLCanvasElement | null>(null);
  const [tol, setTol] = useState(32);
  const [off, setOff] = useState<Point>([0, 0]);
  const drag = useRef<{ start: Point; panel: number; mask: HTMLCanvasElement } | null>(null);
  const cut = s.cut, leaf = s.leaf;

  useEffect(() => { setSel(null); setOff([0, 0]); }, [m, cut?.id, leaf?.id]);
  useEffect(() => {
    const c = view.current && g(view.current);
    if (!c) return;
    c.clearRect(0, 0, W, H);
    const shown = drag.current?.mask ?? sel;
    if (shown) { c.globalAlpha = 0.35; c.drawImage(shown, off[0], off[1]); c.globalAlpha = 1; }
  }, [sel, off, m]);

  const edit = (label: string, run: (layer: HTMLCanvasElement) => void) => {
    if (!cut || !leaf) return;
    if (leaf.locked || !leaf.visible) { toast.info('잠기거나 숨긴 레이어입니다.'); return; }
    s.recordPixels(label, cut.id, leaf.id);
    run(s.ensureLayer(leaf.id));
    s.touch(cut.id, leaf.id);
  };
  const erase = () => sel && edit('선택 영역 지우기', (l) => { const c = g(l); c.save(); c.globalCompositeOperation = 'destination-out'; c.drawImage(sel, 0, 0); c.restore(); });
  const fill = () => sel && edit('선택 영역 채우기', (l) => { const t = make(), c = g(t); c.drawImage(sel, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = s.color; c.fillRect(0, 0, W, H); g(l).drawImage(t, 0, 0); });

  useEffect(() => {
    if (m !== 'wand' || !sel) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape') setSel(null);
      if (e.key === 'Delete') erase();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  if (m === 'off' || !cut) return null;
  const at = (e: RPE): Point => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    const r = (-s.rotation * Math.PI) / 180;
    const sx = e.clientX - (box.left + box.width / 2), sy = e.clientY - (box.top + box.height / 2);
    let x = (sx * Math.cos(r) - sy * Math.sin(r)) / s.zoom;
    if (s.flip) x = -x;
    return [Math.round(x + W / 2), Math.round((sx * Math.sin(r) + sy * Math.cos(r)) / s.zoom + H / 2)];
  };
  const down = (e: RPE<HTMLCanvasElement>) => {
    e.stopPropagation(); e.preventDefault();
    const [x, y] = at(e);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    let mask: HTMLCanvasElement | null = null, panel = -1;
    if (m === 'move') {
      panel = (cut.panels ?? []).findIndex((poly) => g(polyMask(poly)).getImageData(x, y, 1, 1).data[3]! > 0);
      if (panel < 0) { toast.info('분할한 칸을 눌러 끌어 주세요.'); return; }
      mask = polyMask(cut.panels![panel]!);
    } else if (sel && g(sel).getImageData(x, y, 1, 1).data[3]!) mask = sel;
    else { if (!leaf) { toast.info('레이어를 먼저 선택하세요.'); return; } setSel(wandMask(s.ensureLayer(leaf.id), x, y, tol)); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: [x, y], panel, mask };
    setSel(mask);
  };
  const move = (e: RPE) => { const d = drag.current; if (d) { const p = at(e); setOff([p[0] - d.start[0], p[1] - d.start[1]]); } };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const [dx, dy] = off;
    setOff([0, 0]);
    if (d.panel < 0) {
      if (!dx && !dy) return;
      edit('선택 영역 이동', (l) => shift(l, d.mask, dx, dy));
    } else if (dx || dy) {
      const ids = cut.nodes.map((n) => n.id).filter((id) => s.layers.has(id));
      s.editGroup('칸 이동', cut.id, ids, (doc) => ({ ...doc, scenes: doc.scenes.map((sc) => ({ ...sc, cuts: sc.cuts.map((c) => c.id !== cut.id ? c : { ...c, panels: c.panels!.map((poly, i) => i !== d.panel ? poly : poly.map(([x, y]): Point => [x + dx, y + dy])) }) })) }), () => ids.forEach((id) => shift(s.layers.get(id)!, d.mask, dx, dy)));
    }
    setSel(null);
  };

  return <>
    <canvas ref={view} width={W} height={H} aria-label="선택 영역" className="absolute inset-0 size-full" style={{ touchAction: 'none', cursor: m === 'move' ? 'move' : 'crosshair', zIndex: 5 }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setOff([0, 0]); }} />
    {m === 'wand' && <div onPointerDown={(e) => e.stopPropagation()} className="bg-card text-card-foreground" style={{ position: 'fixed', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: 60, display: 'flex', gap: 8, alignItems: 'center', padding: 8, borderRadius: 12, border: '1px solid var(--border)', fontSize: 12, whiteSpace: 'nowrap' }}>
      허용 오차 <input type="range" aria-label="허용 오차" min={0} max={128} value={tol} onChange={(e) => setTol(+e.target.value)} />{tol}
      <button className="chip" disabled={!sel} onClick={fill}>색 채우기</button><button className="chip" disabled={!sel} onClick={erase}>지우기</button><button className="chip" disabled={!sel} onClick={() => setSel(null)}>해제</button>
    </div>}
  </>;
}
