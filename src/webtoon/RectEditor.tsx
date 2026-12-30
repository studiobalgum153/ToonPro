// 칸 상자 편집: 드래그 추가, 이동, 8방향 크기 조절, ×·Delete 삭제.
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { H, W } from './types';
import type { Rect } from './detect';

type Drag = { kind: 'new' | 'move' | 'size'; i: number; x: number; y: number; from: Rect; hx: number; hy: number };
const box = (x1: number, y1: number, x2: number, y2: number): Rect => ({ x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) });

export function RectEditor({ url, rects, onChange }: { url: string; rects: Rect[]; onChange: (r: Rect[]) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<Rect | null>(null);
  const [pick, setPick] = useState(-1);
  const remove = (i: number) => { onChange(rects.filter((_, j) => j !== i)); setPick(-1); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Delete' && pick >= 0) { e.preventDefault(); e.stopPropagation(); remove(pick); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  const at = (e: RPE) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [Math.round(Math.max(0, Math.min(W, p.x))), Math.round(Math.max(0, Math.min(H, p.y)))] as const;
  };
  const start = (e: RPE, kind: Drag['kind'], i = -1, hx = 0, hy = 0) => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    drag.current = { kind, i, x, y, hx, hy, from: rects[i] ?? { x, y, w: 0, h: 0 } };
    setPick(i);
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = at(e), f = d.from;
    if (d.kind === 'new') { setGhost(box(d.x, d.y, x, y)); return; }
    const next = d.kind === 'move'
      ? { ...f, x: Math.max(0, Math.min(W - f.w, f.x + x - d.x)), y: Math.max(0, Math.min(H - f.h, f.y + y - d.y)) }
      : box(d.hx < 0 ? x : f.x, d.hy < 0 ? y : f.y, d.hx > 0 ? x : f.x + f.w, d.hy > 0 ? y : f.y + f.h);
    if (next.w >= 30 && next.h >= 30) onChange(rects.map((r, i) => (i === d.i ? next : r)));
  };
  const end = () => {
    if (drag.current?.kind === 'new' && ghost && ghost.w > 30 && ghost.h > 30) { onChange([...rects, ghost]); setPick(rects.length); }
    drag.current = null;
    setGhost(null);
  };
  return <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="h-full min-w-0 flex-1" style={{ touchAction: 'none', cursor: 'crosshair' }} onPointerDown={(e) => start(e, 'new')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
    <image href={url} width={W} height={H} />
    {rects.map((r, i) => <g key={i}>
      <rect {...{ x: r.x, y: r.y, width: r.w, height: r.h }} fill={i === pick ? '#e0b02055' : '#e0b02030'} stroke="#d9a400" strokeWidth={i === pick ? 8 : 5} style={{ cursor: 'move' }} onPointerDown={(e) => start(e, 'move', i)} />
      <text x={r.x + 12} y={r.y + 40} fontSize="34" fontWeight="700" fill="#7a5c00" pointerEvents="none">{i + 1}</text>
      {[-1, 0, 1].flatMap((hx) => [-1, 0, 1].map((hy) => (hx || hy ? <rect key={`${hx}${hy}`} x={r.x + ((hx + 1) * r.w) / 2 - 11} y={r.y + ((hy + 1) * r.h) / 2 - 11} width="22" height="22" fill="#fff" stroke="#8a6800" strokeWidth="4" style={{ cursor: hx && hy ? (hx === hy ? 'nwse-resize' : 'nesw-resize') : hx ? 'ew-resize' : 'ns-resize' }} onPointerDown={(e) => start(e, 'size', i, hx, hy)} /> : null)))}
      <g style={{ cursor: 'pointer' }} role="button" aria-label={`${i + 1}번 칸 삭제`} onPointerDown={(e) => { e.stopPropagation(); remove(i); }}>
        <circle cx={r.x + r.w - 34} cy={r.y + 34} r="22" fill="#222" />
        <text x={r.x + r.w - 34} y={r.y + 45} textAnchor="middle" fontSize="32" fill="#fff">×</text>
      </g>
    </g>)}
    {ghost && <rect {...{ x: ghost.x, y: ghost.y, width: ghost.w, height: ghost.h }} fill="#e0b02033" stroke="#d9a400" strokeWidth="5" strokeDasharray="16 10" />}
  </svg>;
}
