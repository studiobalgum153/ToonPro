// 효과를 현재 컷의 새 레이어로 올립니다. 되돌리기(Ctrl+Z)로 취소할 수 있습니다.
import { toast } from 'sonner';
import { importedToNodes } from './files';
import type { useStudio } from './store';
import { H, W } from './types';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export function addLayer(s: ReturnType<typeof useStudio>, name: string, draw: Draw, blend?: GlobalCompositeOperation) {
  const cut = s.cut;
  if (!cut) return void toast.error('효과를 올릴 컷이 없습니다.');
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  draw(canvas.getContext('2d')!, W, H);
  const added = importedToNodes(name, [{ group: '효과', name, canvas }]);
  for (const [id, c] of added.canvases) { s.layers.set(id, c); s.touch(cut.id, id); }
  s.updateCut('효과 적용', cut.id, (c) => ({ ...c, nodes: [...c.nodes, ...added.nodes.map((n) => (n.kind === 'layer' && blend ? { ...n, blend } : n))] }));
  toast.success(`‘${name}’ 적용`);
}

const tint = (color: string): Draw => (ctx, w, h) => { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); };
const glow: Draw = (ctx, w, h) => { const g = ctx.createRadialGradient(w / 2, h / 3, 0, w / 2, h / 3, w * 0.8); g.addColorStop(0, '#fff6d8aa'); g.addColorStop(1, '#fff6d800'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
const lines: Draw = (ctx, w, h) => {
  ctx.fillStyle = '#111';
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, r = Math.hypot(w, h) / 2, in_ = w * (0.38 + (i % 5) * 0.04); ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * in_, h / 2 + Math.sin(a) * in_); ctx.lineTo(w / 2 + Math.cos(a - 0.012) * r, h / 2 + Math.sin(a - 0.012) * r); ctx.lineTo(w / 2 + Math.cos(a + 0.012) * r, h / 2 + Math.sin(a + 0.012) * r); ctx.fill(); }
};
const EFFECTS: [RegExp, Draw, GlobalCompositeOperation?][] = [
  [/집중선/, lines],
  [/블룸|빛번짐|글로우|빛망울/, glow, 'screen'],
  [/역광|노을/, tint('#ff9a5566'), 'multiply'],
  [/시네마틱 틸/, tint('#1f7a8c55'), 'soft-light'],
  [/필름|빈티지/, tint('#a67c4a55'), 'multiply'],
];
/** 그림 효과 이름이면 바로 올리고 true를 돌려줍니다. */
export function applyEffect(s: ReturnType<typeof useStudio>, name: string) {
  const hit = EFFECTS.find(([re]) => re.test(name));
  if (hit) addLayer(s, name, hit[1], hit[2]);
  return !!hit;
}
