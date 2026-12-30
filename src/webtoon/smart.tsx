// 스마트 레이어 분리. 말칸은 밝기로 추정하고, 인물·소품은 테두리를 그려 오려 냅니다.
import { useRef, useState, useSyncExternalStore, type PointerEvent as RPE } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { bubbleMask } from './splitCuts';
import { H, W, uid, type LayerNode, type Point } from './types';

const make = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
const g = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
const node = (kind: LayerNode['kind'], name: string, parentId: string | null): LayerNode => ({ id: uid('n'), parentId, kind, name, visible: true, locked: false, opacity: 1, blend: 'source-over', ...(kind === 'target' && { targetKind: 'effect' as const }) });

/** 그림 한 장을 폴더 구조로 나눕니다. 아래 → 위 순서입니다. */
export function smartLayers(flat: HTMLCanvasElement) {
  const img = g(flat).getImageData(0, 0, W, H);
  const speech = bubbleMask(img, 0, 0, W, H);
  const back = new ImageData(W, H), rim = new ImageData(W, H), text = new ImageData(W, H);
  const near = (x: number, y: number) => [-8, -4, 0, 4, 8].some((dy) => [-8, -4, 0, 4, 8].some((dx) => speech[Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))]));
  for (let i = 0; i < W * H; i++) {
    const o = i * 4, lum = 0.299 * img.data[o]! + 0.587 * img.data[o + 1]! + 0.114 * img.data[o + 2]!;
    if (speech[i]) rim.data.set([255, 255, 255, 255], o);
    if (lum >= 235) continue;
    const to = speech[i] ? text : near(i % W, Math.floor(i / W)) ? rim : back;
    to.data.set([20, 20, 20, Math.min(255, (255 - lum) * 1.25)], o);
  }
  const nodes: LayerNode[] = [], canvases: [string, HTMLCanvasElement][] = [];
  const folder = (name: string) => { const n = node('target', name, null); nodes.push(n); return n.id; };
  const leaf = (parent: string, name: string, data?: ImageData) => { const n = node('layer', name, parent), c = make(); if (data) g(c).putImageData(data, 0, 0); nodes.push(n); canvases.push([n.id, c]); };
  const bg = folder('배경'); leaf(bg, '배경 채색'); leaf(bg, '배경 선화', back);
  folder('아이템 · 소품');
  folder('인물');
  const fx = folder('효과음'); leaf(fx, '집중선'); leaf(fx, '손글씨');
  const talk = folder('말칸 · 대사'); leaf(talk, '말풍선 테두리', rim); leaf(talk, '대사 글자', text);
  return { nodes, canvases };
}

type Mode = 'off' | 'person' | 'item' | 'shift';
let mode: Mode = 'off';
const subs = new Set<() => void>();
const setMode = (m: Mode) => { mode = m; subs.forEach((f) => f()); };
const useMode = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => mode, () => mode);

export function SmartPanel() {
  const s = useStudio();
  const m = useMode();
  const run = () => {
    const cut = s.cut;
    if (!cut) return;
    if (cut.nodes.some((n) => n.name === '배경 선화')) { toast.info('이미 분리한 컷입니다.'); return; }
    const flat = make(), c = g(flat);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    const used = cut.nodes.filter((n) => n.kind === 'layer' && n.visible && s.layers.get(n.id));
    used.forEach((n) => c.drawImage(s.layers.get(n.id)!, 0, 0));
    const made = smartLayers(flat);
    made.canvases.forEach(([id, v]) => s.layers.set(id, v));
    const hide = new Set(used.map((n) => n.id));
    s.updateDoc('스마트 레이어 분리', (d) => ({ ...d, scenes: d.scenes.map((sc) => ({ ...sc, cuts: sc.cuts.map((x) => (x.id !== cut.id ? x : { ...x, nodes: [...x.nodes.map((n) => (hide.has(n.id) ? { ...n, visible: false } : n)), ...made.nodes] })) })) }));
    made.canvases.forEach(([id]) => s.touch(cut.id, id));
    toast.success('말칸과 배경을 나눴습니다. 인물·소품은 버튼을 누르고 테두리를 그려 주세요.');
  };
  const btn = (id: Mode, name: string) => <button type="button" className={'chip' + (m === id ? ' on' : '')} aria-pressed={m === id} onClick={() => setMode(m === id ? 'off' : id)}>{name}</button>;
  return <div className="flex flex-wrap gap-1 p-2 text-xs">
    <button type="button" className="chip" onClick={run}>✨ 스마트 레이어 자동 분리</button>
    {btn('person', '인물 오려내기')}{btn('item', '소품 오려내기')}{btn('shift', '선택 폴더 이동')}
  </div>;
}

export function SmartOverlay() {
  const s = useStudio();
  const m = useMode();
  const path = useRef<Point[]>([]);
  const [shown, setShown] = useState<Point[]>([]);
  const cut = s.cut;
  if (m === 'off' || !cut) return null;
  const at = (e: RPE): Point => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    const r = (-s.rotation * Math.PI) / 180, sx = e.clientX - (box.left + box.width / 2), sy = e.clientY - (box.top + box.height / 2);
    let x = (sx * Math.cos(r) - sy * Math.sin(r)) / s.zoom;
    if (s.flip) x = -x;
    return [Math.round(x + W / 2), Math.round((sx * Math.sin(r) + sy * Math.cos(r)) / s.zoom + H / 2)];
  };
  const apply = (p: Point[]) => {
    if (m === 'shift') {
      const parent = cut.nodes.find((n) => n.id === s.leaf?.id)?.parentId;
      const ids = cut.nodes.filter((n) => n.parentId === parent && n.kind === 'layer' && !n.locked && s.layers.has(n.id)).map((n) => n.id);
      const dx = p.at(-1)![0] - p[0]![0], dy = p.at(-1)![1] - p[0]![1];
      if (!parent || !ids.length) { toast.info('레이어 트리에서 옮길 폴더 안의 레이어를 고르세요.'); return; }
      s.editGroup('폴더 이동', cut.id, ids, (d) => d, () => ids.forEach((id) => { const c = s.layers.get(id)!, t = make(); g(t).drawImage(c, 0, 0); g(c).clearRect(0, 0, W, H); g(c).drawImage(t, dx, dy); }));
      return;
    }
    const find = (name: string) => cut.nodes.find((n) => n.name === name);
    const group = find(m === 'person' ? '인물' : '아이템 · 소품'), line = find('배경 선화'), color = find('배경 채색');
    if (!group || !line || !color) { toast.info('먼저 ‘스마트 레이어 자동 분리’를 눌러 주세요.'); return; }
    if (p.length < 3) return;
    const mask = make(), mc = g(mask);
    mc.beginPath(); p.forEach(([x, y]) => mc.lineTo(x, y)); mc.fill();
    const count = cut.nodes.filter((n) => n.parentId === group.id).length + 1;
    const box = node('part', m === 'person' ? `인물 ${count}${count === 1 ? ' (주인공)' : ''}` : `아이템 ${count}`, group.id);
    const made = [[color, '채색'], [line, '선화']] as const;
    const fresh = made.map(([from, name]) => {
      const n = node('layer', name, box.id), c = make();
      g(c).drawImage(s.layers.get(from.id)!, 0, 0); g(c).globalCompositeOperation = 'destination-in'; g(c).drawImage(mask, 0, 0); g(c).globalCompositeOperation = 'source-over';
      s.layers.set(n.id, c);
      return n;
    });
    s.editGroup('오려내기', cut.id, [color.id, line.id], (d) => ({ ...d, scenes: d.scenes.map((sc) => ({ ...sc, cuts: sc.cuts.map((x) => (x.id !== cut.id ? x : { ...x, nodes: [...x.nodes, box, ...fresh] })) })) }),
      () => [color, line].forEach((n) => { const c = g(s.layers.get(n.id)!); c.save(); c.globalCompositeOperation = 'destination-out'; c.drawImage(mask, 0, 0); c.restore(); }));
    fresh.forEach((n) => s.touch(cut.id, n.id));
    toast.success(`‘${box.name}’ 폴더를 만들었습니다.`);
  };
  return <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" style={{ touchAction: 'none', cursor: m === 'shift' ? 'move' : 'crosshair', zIndex: 6 }}
    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); path.current = [at(e)]; setShown(path.current); }}
    onPointerMove={(e) => { if (path.current.length) { path.current = [...path.current, at(e)]; setShown(path.current); } }}
    onPointerUp={() => { const p = path.current; path.current = []; setShown([]); if (p.length) apply(p); }}
    onPointerCancel={() => { path.current = []; setShown([]); }}>
    {m !== 'shift' && <polygon points={shown.join(' ')} fill="#6366f133" stroke="#6366f1" strokeWidth="4" strokeDasharray="12 8" />}
  </svg>;
}
