// 칸 하나를 컷 하나로 만듭니다. 선화·말풍선은 밝기로 추정하고, 인물·배경은 빈 레이어로 둡니다.
import { importedToNodes } from './files';
import { H, W, uid, makeTarget, type Cut, type Point } from './types';
import type { Rect } from './detect';
import { smartLayers } from './smart';

export interface Split { smart?: boolean; line: boolean; bubble: boolean; person: boolean; back: boolean }
const make = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
const g = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** 테두리에 닿지 않고 글자(어두운 점)를 품은 둥근 흰 영역을 말풍선으로 추정합니다. */
export function bubbleMask(img: ImageData, x0: number, y0: number, w: number, h: number) {
  const d = img.data, seen = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const bright = (i: number) => { const o = ((y0 + Math.floor(i / w)) * W + x0 + (i % w)) * 4; return d[o]! + d[o + 1]! + d[o + 2]! > 705; };
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !bright(s)) continue;
    const stack = [s], rows = new Map<number, [number, number]>();
    let n = 0, edge = false;
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = Math.floor(i / w), r = rows.get(y);
      n++;
      rows.set(y, r ? [Math.min(r[0], x), Math.max(r[1], x)] : [x, x]);
      if (x < 2 || y < 2 || x > w - 3 || y > h - 3) edge = true;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && bright(j)) { seen[j] = 1; stack.push(j); }
    }
    const filled = [...rows.values()].reduce((a, [l, r]) => a + r - l + 1, 0);
    const bw = Math.max(...[...rows.values()].map((r) => r[1])) - Math.min(...[...rows.values()].map((r) => r[0])) + 1;
    if (edge || n < w * h * 0.015 || n > w * h * 0.3 || filled / (bw * rows.size) < 0.6 || n / filled > 0.97) continue;
    for (const [y, [l, r]] of rows) out.fill(1, y * w + l, y * w + r + 1);
  }
  return out;
}

export function splitCuts(page: HTMLCanvasElement, rects: Rect[], name: string, lineOnly: boolean, split: Split) {
  return [...rects].sort((a, b) => a.y - b.y || a.x - b.x).map((r, index) => {
    const k = Math.min((W - 40) / r.w, (H - 40) / r.h), w = Math.round(r.w * k), h = Math.round(r.h * k);
    const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
    const source = make();
    g(source).drawImage(page, r.x, r.y, r.w, r.h, x, y, w, h);
    const img = g(source).getImageData(0, 0, W, H);
    const speech = split.bubble ? bubbleMask(img, x, y, w, h) : null;
    const line = new ImageData(W, H), balloon = new ImageData(W, H);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const o = ((y + py) * W + x + px) * 4;
      const lum = 0.299 * img.data[o]! + 0.587 * img.data[o + 1]! + 0.114 * img.data[o + 2]!;
      if (speech?.[py * w + px]) balloon.data.set(img.data.subarray(o, o + 4), o);
      else if (lum < 235) line.data.set([20, 20, 20, Math.min(255, (255 - lum) * 1.25)], o);
    }
    const layer = (data?: ImageData) => { const c = make(); if (data) g(c).putImageData(data, 0, 0); return c; };
    const parts = [
      { group: '원본', name: '원본 그림', canvas: lineOnly ? layer(line) : source },
      ...(split.back ? [{ group: '작업', name: '배경', canvas: make() }] : []),
      ...(split.person ? [{ group: '작업', name: '인물', canvas: make() }] : []),
      { group: '작업', name: '밑색', canvas: make() },
      { group: '작업', name: '선화', canvas: split.line ? layer(line) : make() },
      ...(split.bubble ? [{ group: '작업', name: '말풍선 그림', canvas: layer(balloon) }] : []),
    ];
    const { nodes, canvases } = importedToNodes('원본', parts);
    // 선화를 따로 뽑았다면 원본과 겹쳐 진해지지 않게 원본을 숨깁니다.
    if (split.line && lineOnly) for (const n of nodes) if (n.name === '원본 그림') n.visible = false;
    if (split.smart) {
      const flat = make(), c = g(flat);
      c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(source, 0, 0);
      const smart = smartLayers(flat);
      const origin = importedToNodes('원본', [{ group: '원본', name: '원본 그림', canvas: source }]);
      for (const n of origin.nodes) if (n.name === '원본 그림') n.visible = false;
      nodes.splice(0, nodes.length, ...origin.nodes, ...smart.nodes);
      canvases.splice(0, canvases.length, ...origin.canvases, ...smart.canvases);
    }
    const panel: Point[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    const cut: Cut = { id: uid('cut'), name: `${name} ${index + 1}`, done: false, bubbles: [], nodes: [...nodes, ...makeTarget('dialogue', '대사')], panels: [panel], frame: { width: 5, color: '#111111', line: 'solid', gap: 20, margin: 20 } };
    return { cut, canvases };
  });
}
