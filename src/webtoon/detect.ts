export interface Rect { x: number; y: number; w: number; h: number }

/** 흰 여백 띠를 따라 재귀적으로 나눠 사각형 칸을 찾습니다. ink[i]=1 이면 어두운 픽셀. */
export function detectPanels(ink: Uint8Array, width: number, height: number): Rect[] {
  const minGap = Math.max(4, Math.round(width * 0.006));
  const out: Rect[] = [];
  const runs = (length: number, filled: (i: number) => boolean) => {
    const list: [number, number][] = [];
    let start = -1, last = -1;
    for (let i = 0; i < length; i++) {
      if (!filled(i)) continue;
      if (start < 0) start = i;
      else if (i - last - 1 >= minGap) { list.push([start, last + 1]); start = i; }
      last = i;
    }
    if (start >= 0) list.push([start, last + 1]);
    return list;
  };
  const walk = (r: Rect, depth: number) => {
    const count = (vertical: boolean, i: number) => {
      let n = 0;
      const len = vertical ? r.h : r.w;
      for (let k = 0; k < len; k++) n += ink[vertical ? (r.y + k) * width + r.x + i : (r.y + i) * width + r.x + k]!;
      return n > len * 0.005;
    };
    const rows = runs(r.h, (i) => count(false, i));
    if (depth < 6 && rows.length > 1) return rows.forEach(([a, b]) => walk({ ...r, y: r.y + a, h: b - a }, depth + 1));
    const cols = runs(r.w, (i) => count(true, i));
    if (depth < 6 && cols.length > 1) return cols.forEach(([a, b]) => walk({ ...r, x: r.x + a, w: b - a }, depth + 1));
    if (!rows[0] || !cols[0]) return;
    const box = { x: r.x + cols[0][0], y: r.y + rows[0][0], w: cols[0][1] - cols[0][0], h: rows[0][1] - rows[0][0] };
    if (box.w > width * 0.12 && box.h > height * 0.06) out.push(box);
  };
  walk({ x: 0, y: 0, w: width, h: height }, 0);
  return out;
}
