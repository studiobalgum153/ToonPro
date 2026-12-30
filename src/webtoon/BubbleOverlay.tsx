// 말풍선 편집: 추가, 더블클릭 대사 수정, 크기·꼬리 핸들, Ctrl+D 복제, Delete 삭제.
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { useStudio } from './store';
import { hitBubble, measureBubble } from './render';
import { H, W, type Bubble, type BubbleShape } from './types';

const ADD: [string, string, BubbleShape, number][] = [['+일반', '대사', 'normal', 1], ['+생각', '생각', 'thought', 1], ['+외침', '외침!', 'shout', 1], ['+나레이션', '나레이션', 'box', 1], ['+효과음', '쾅!', 'none', 2]];
const pen = () => document.createElement('canvas').getContext('2d')!;

export function BubbleOverlay() {
  const s = useStudio();
  const root = useRef<HTMLDivElement>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const moved = useRef(false);
  const cut = s.cut, on = s.tool === 'bubble';
  const b = cut?.bubbles.find((x) => x.id === s.sel.bubbleId);
  const latest = useRef({ s, b });
  latest.current = { s, b };

  const at = (e: { clientX: number; clientY: number }) => {
    const box = root.current!.parentElement!.getBoundingClientRect();
    const r = (-s.rotation * Math.PI) / 180, sx = e.clientX - (box.left + box.width / 2), sy = e.clientY - (box.top + box.height / 2);
    let x = (sx * Math.cos(r) - sy * Math.sin(r)) / s.zoom;
    if (s.flip) x = -x;
    return [Math.round(x + W / 2), Math.round((sx * Math.sin(r) + sy * Math.cos(r)) / s.zoom + H / 2)] as const;
  };
  const add = (text: string, shape: BubbleShape, scale: number, x = W / 2, y = H / 3) => {
    if (!cut) return;
    const made = s.addBubble(cut.id, text, x, y);
    s.patchBubble(cut.id, made.id, { shape, scale }, '말풍선 추가', false);
    setEdit(made.id);
  };

  useEffect(() => {
    const host = root.current?.parentElement;
    if (!host || !on || !cut) return;
    const dbl = (e: MouseEvent) => {
      const [x, y] = at(e);
      const hit = hitBubble(pen(), cut, x, y);
      if (hit) { s.setSel({ bubbleId: hit.id }); setEdit(hit.id); } else add('대사', 'normal', 1, x, y);
    };
    host.addEventListener('dblclick', dbl);
    return () => host.removeEventListener('dblclick', dbl);
  });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const { s, b } = latest.current;
      if (!b || !s.cut || s.tool !== 'bubble' || (e.target as HTMLElement).closest('input,textarea,[role=dialog]')) return;
      if (e.key === 'Delete') { e.preventDefault(); s.removeBubble(s.cut.id, b.id); }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        e.preventDefault();
        const copy = s.addBubble(s.cut.id, b.text, b.x + 30, b.y + 30, b.who);
        const { id: _id, x: _x, y: _y, who: _who, text: _text, ...style } = b;
        s.patchBubble(s.cut.id, copy.id, style, '말풍선 복제', false);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const patch = (p: Partial<Bubble>, record = true) => b && cut && s.patchBubble(cut.id, b.id, p, '말풍선 수정', record);
  const drag = (apply: (x: number, y: number) => Partial<Bubble>) => ({
    onPointerDown: (e: RPE) => { e.stopPropagation(); e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); moved.current = false; },
    onPointerMove: (e: RPE) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; e.stopPropagation(); const [x, y] = at(e); patch(apply(x, y), !moved.current); moved.current = true; },
  });
  if (!on || !cut) return <div ref={root} hidden />;
  const size = b ? measureBubble(pen(), b) : null, k = b?.scale ?? 1;
  const dot = (x: number, y: number) => ({ position: 'absolute', left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: 16, height: 16, margin: -8, borderRadius: 8, background: '#6366f1', border: '2px solid #fff', touchAction: 'none', zIndex: 6 }) as const;
  const stop = { onPointerDown: (e: RPE) => e.stopPropagation() };

  return <div ref={root}>
    {b && size && <>
      <span title="크기 조절" style={{ ...dot(b.x + size.rx * k, b.y + size.ry * k), cursor: 'nwse-resize' }} {...drag((x, y) => ({ scale: Math.min(4, Math.max(0.4, Math.hypot(x - b.x, y - b.y) / Math.hypot(size.rx, size.ry))) }))} />
      {b.shape !== 'none' && <span title="꼬리 끝" style={{ ...dot(b.x + (b.tail?.[0] ?? 0), b.y + (b.tail?.[1] ?? size.ry * k + 24)), background: '#f59e0b', cursor: 'crosshair' }} {...drag((x, y) => ({ tail: [x - b.x, y - b.y] }))} />}
    </>}
    <div {...stop} className="bg-card text-card-foreground" style={{ position: 'fixed', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: 60, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, alignItems: 'center', padding: 8, borderRadius: 12, border: '1px solid var(--border)', fontSize: 12, width: 'max-content', maxWidth: '96vw' }}>
      {ADD.map(([label, text, shape, scale]) => <button key={label} type="button" className="chip" onClick={() => add(text, shape, scale)}>{label}</button>)}
      {b && <>
        <label>글자색 <input type="color" value={b.color ?? '#1b1b1f'} onChange={(e) => patch({ color: e.target.value })} /></label>
        <label>테두리 <input type="range" min={0} max={10} value={b.stroke ?? 3} onChange={(e) => patch({ stroke: +e.target.value })} style={{ width: 70 }} /></label>
        <button type="button" className="chip" onClick={() => setEdit(b.id)}>대사 수정</button>
      </>}
      {edit && b?.id === edit && <textarea key={edit} autoFocus aria-label="대사" rows={2} defaultValue={b.text} className="bg-background" style={{ flexBasis: '100%', borderRadius: 8, padding: 6 }} onFocus={(e) => e.target.select()} onBlur={(e) => { if (e.target.value.trim()) patch({ text: e.target.value }); setEdit(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} />}
    </div>
  </div>;
}
