// 컷 합성과 말풍선 그리기
import { H, W, childrenOf, type Bubble, type Cut, type LayerNode } from "./types";

export type LayerStore = Map<string, HTMLCanvasElement>;

export function newCanvas(w = W, h = H) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export const ctx2d = (c: HTMLCanvasElement) => {
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) throw new Error("캔버스를 만들 수 없습니다.");
  return x;
};

const FONT = '26px Pretendard, "Malgun Gothic", sans-serif';
const LINE = 34;
const MAX_TEXT = 230;

function wrap(ctx: CanvasRenderingContext2D, text: string): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    for (const ch of para) {
      if (cur && ctx.measureText(cur + ch).width > MAX_TEXT) { lines.push(cur); cur = ch.trimStart(); }
      else cur += ch;
    }
    lines.push(cur);
  }
  return lines.length ? lines : [""];
}

export interface BubbleBox { lines: string[]; rx: number; ry: number }

export function measureBubble(ctx: CanvasRenderingContext2D, b: Bubble): BubbleBox {
  ctx.save();
  ctx.font = FONT;
  const lines = wrap(ctx, b.text || " ");
  const tw = Math.max(40, ...lines.map((l) => ctx.measureText(l).width));
  ctx.restore();
  const th = lines.length * LINE;
  const pad = b.shape === "shout" ? 1.05 : 0.82;
  return { lines, rx: tw * pad + 26, ry: th * pad + 30 > 60 ? th * 0.7 + 30 : 60 };
}

export function hitBubble(ctx: CanvasRenderingContext2D, cut: Cut, x: number, y: number): Bubble | null {
  for (let i = cut.bubbles.length - 1; i >= 0; i--) {
    const b = cut.bubbles[i];
    if (!b) continue;
    const { rx, ry } = measureBubble(ctx, b);
    const k = b.scale ?? 1;
    const dx = (x - b.x) / (rx * k);
    const dy = (y - b.y) / (ry * k);
    if (dx * dx + dy * dy <= 1) return b;
  }
  return null;
}

export function drawBubble(ctx: CanvasRenderingContext2D, b: Bubble, selected = false) {
  const { lines, rx, ry } = measureBubble(ctx, b);
  ctx.save();
  ctx.translate(b.x, b.y);
  const k = b.scale ?? 1, line = b.stroke ?? 3;
  ctx.scale(k, k);
  if (b.tail && b.shape !== "none") {
    // 꼬리를 먼저 그리고 몸통으로 밑동을 덮습니다.
    const [tx, ty] = [b.tail[0] / k, b.tail[1] / k];
    const a = Math.atan2(ty, tx), r = Math.min(rx, ry) * 0.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a + 1.57) * r * 0.45, Math.sin(a + 1.57) * r * 0.45);
    ctx.lineTo(tx, ty);
    ctx.lineTo(Math.cos(a - 1.57) * r * 0.45, Math.sin(a - 1.57) * r * 0.45);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#1b1b1f"; ctx.lineWidth = line; ctx.lineJoin = "round";
    ctx.fill(); if (line) ctx.stroke();
  }
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1b1b1f";
  ctx.lineWidth = line || 0.01;
  if (!line) ctx.strokeStyle = "transparent";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (b.shape === "none") {
    // 몸통 없이 글자만
  } else if (b.shape === "box") {
    ctx.rect(-rx * 0.9, -ry * 0.8, rx * 1.8, ry * 1.6);
  } else if (b.shape === "shout") {
    const spikes = 18;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const k = i % 2 === 0 ? 1.18 : 0.9;
      ctx.lineTo(Math.cos(a) * rx * k, Math.sin(a) * ry * k);
    }
    ctx.closePath();
  } else if (b.shape === "thought") {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * rx * 0.86;
      const y = Math.sin(a) * ry * 0.86;
      ctx.moveTo(x + rx * 0.3, y);
      ctx.arc(x, y, rx * 0.3, 0, Math.PI * 2);
    }
  } else {
    if (b.shape === "whisper") ctx.setLineDash([10, 8]);
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  }
  if (b.shape === "thought") {
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.98, ry * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fill();
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (b.shape === "question") {
    // 물음: 작은 꼬리 방울
    ctx.beginPath();
    ctx.arc(-rx * 0.7, ry * 1.05, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = b.color ?? "#1b1b1f";
  ctx.font = (b.shape === "shout" ? "bold " : "") + FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * LINE));
  if (selected) {
    ctx.strokeStyle = "#2f7fc1";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(-rx * 1.2, -ry * 1.2, rx * 2.4, ry * 2.4);
  }
  ctx.restore();
}

export interface CompositeOptions {
  /** 그리지 않을 레이어 */
  skip?: Set<string>;
  selectedBubble?: string | null;
  paper?: boolean;
}

/** 컷 하나를 아래 → 위 순서로 합성합니다. 대사 대상 자리에서 말풍선을 그립니다. */
/** 칸 바깥을 흰색으로 가리고 칸선을 그립니다. 원본 레이어는 바뀌지 않습니다. */
function paintFrame(ctx: CanvasRenderingContext2D, cut: Cut) {
  if (!cut.panels?.length || !cut.frame) return;
  const { width, color, line } = cut.frame;
  const trace = (p: [number, number][], jitter = 0) => {
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]!;
      if (i === 0) ctx.moveTo(a[0], a[1]);
      const steps = jitter ? 24 : 1;
      for (let k = 1; k <= steps; k++) {
        const j = k < steps ? Math.sin(k * 12.9898 + i * 78.233) * jitter : 0;
        ctx.lineTo(a[0] + ((b[0] - a[0]) * k) / steps + j, a[1] + ((b[1] - a[1]) * k) / steps + j);
      }
    });
    ctx.closePath();
  };
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#fff";
  {
    // 칸마다 뚫어 낸 여백 가리개
    const mask = document.createElement("canvas");
    mask.width = W; mask.height = H;
    const m = mask.getContext("2d")!;
    m.fillStyle = "#fff";
    m.fillRect(0, 0, W, H);
    m.globalCompositeOperation = "destination-out";
    for (const p of cut.panels) {
      m.beginPath();
      p.forEach((q, i) => (i ? m.lineTo(q[0], q[1]) : m.moveTo(q[0], q[1])));
      m.closePath();
      m.fill();
    }
    ctx.drawImage(mask, 0, 0);
  }
  if (width > 0) {
    ctx.strokeStyle = color;
    ctx.lineJoin = "miter";
    for (const p of cut.panels) {
      ctx.lineWidth = width;
      ctx.beginPath(); trace(p, line === "rough" ? width * 0.4 : 0); ctx.stroke();
      if (line === "double" && width >= 3) { ctx.strokeStyle = "#fff"; ctx.lineWidth = width / 3; ctx.stroke(); ctx.strokeStyle = color; }
    }
  }
  ctx.restore();
}

export function compositeCut(ctx: CanvasRenderingContext2D, cut: Cut, layers: LayerStore, opt: CompositeOptions = {}) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (opt.paper === false) ctx.clearRect(0, 0, W, H);
  else { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); }
  let bubblesDrawn = false;
  let framed = false;
  const frameOnce = () => { if (!framed) { framed = true; paintFrame(ctx, cut); } };
  const walk = (node: LayerNode, alpha: number) => {
    if (!node.visible) return;
    const a = alpha * node.opacity;
    if (node.kind === "layer") {
      const c = layers.get(node.id);
      if (!c || opt.skip?.has(node.id)) return;
      ctx.globalAlpha = a;
      ctx.globalCompositeOperation = node.blend;
      ctx.drawImage(c, 0, 0);
      return;
    }
    if (node.kind === "target" && node.targetKind === "dialogue") frameOnce();
    for (const child of childrenOf(cut.nodes, node.id)) walk(child, a);
    if (node.kind === "target" && node.targetKind === "dialogue") {
      ctx.globalAlpha = a;
      ctx.globalCompositeOperation = "source-over";
      for (const b of cut.bubbles) drawBubble(ctx, b, b.id === opt.selectedBubble);
      bubblesDrawn = true;
    }
  };
  for (const top of childrenOf(cut.nodes, null)) walk(top, 1);
  frameOnce();
  // 대사 대상이 삭제된 컷이라도 말풍선은 맨 위에 그립니다.
  if (!bubblesDrawn && !cut.nodes.some((n) => n.targetKind === "dialogue")) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    for (const b of cut.bubbles) drawBubble(ctx, b, b.id === opt.selectedBubble);
  }
  ctx.restore();
}
