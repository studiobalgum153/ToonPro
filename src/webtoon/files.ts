// 파일 입출력: ag-psd(PSD·PSB), Electron + Python 포맷 엔진(ORA·TIFF 등), PNG
import { compositeCut, ctx2d, drawBubble, newCanvas, type LayerStore } from "./render";
import {
  H, W, childrenOf, leafState, makePart, uid,
  type Cut, type LayerNode, type Scene,
} from "./types";

type PsdLayer = import("ag-psd").Layer;

const BLEND: Partial<Record<GlobalCompositeOperation, NonNullable<PsdLayer["blendMode"]>>> = {
  "source-over": "normal", multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten",
};

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function bubbleLayer(cut: Cut) {
  const c = newCanvas();
  const x = ctx2d(c);
  for (const b of cut.bubbles) drawBubble(x, b);
  return c;
}

export function flatten(cut: Cut, layers: LayerStore) {
  const c = newCanvas();
  compositeCut(ctx2d(c), cut, layers);
  return c;
}

/** 장면 > 컷 트리를 그룹 구조 그대로 PSD·PSB 로 저장합니다. */
export async function exportPsd(cut: Cut, layers: LayerStore, psb: boolean) {
  const { writePsd } = await import("ag-psd");
  const build = (parentId: string | null): PsdLayer[] =>
    childrenOf(cut.nodes, parentId).map((n): PsdLayer => {
      const base: PsdLayer = { name: n.name, hidden: !n.visible, opacity: n.opacity, blendMode: BLEND[n.blend] ?? "normal" };
      if (n.kind === "layer") {
        const c = layers.get(n.id);
        return c ? { ...base, canvas: c } : base;
      }
      const children = build(n.id);
      if (n.targetKind === "dialogue" && cut.bubbles.length) children.push({ name: "말풍선", canvas: bubbleLayer(cut) });
      return { ...base, opened: true, children };
    });
  const buf = writePsd({ width: W, height: H, canvas: flatten(cut, layers), children: build(null) }, { psb });
  download(new Blob([buf]), `${cut.name}.${psb ? "psb" : "psd"}`);
}

export interface Imported { group: string; name: string; canvas: HTMLCanvasElement }

/** PSD 를 읽어 (그룹, 이름, 캔버스) 목록으로 돌려줍니다. 아래 → 위 순서. */
export async function readPsdFile(file: File): Promise<Imported[]> {
  const { readPsd } = await import("ag-psd");
  const psd = readPsd(await file.arrayBuffer());
  const k = Math.min(1, W / psd.width, H / psd.height);
  const out: Imported[] = [];
  const walk = (list: PsdLayer[] | undefined, path: string[]) => {
    for (const l of list ?? []) {
      if (l.children) { walk(l.children, [...path, l.name ?? "그룹"]); continue; }
      if (!l.canvas) continue;
      const c = newCanvas();
      ctx2d(c).drawImage(l.canvas, (l.left ?? 0) * k, (l.top ?? 0) * k, l.canvas.width * k, l.canvas.height * k);
      out.push({ group: path.join(" / ") || "레이어", name: l.name ?? "레이어", canvas: c });
    }
  };
  walk(psd.children, []);
  if (!out.length && psd.canvas) {
    const c = newCanvas();
    ctx2d(c).drawImage(psd.canvas, 0, 0, psd.width * k, psd.height * k);
    out.push({ group: "레이어", name: file.name, canvas: c });
  }
  return out;
}

export function dataUrlToCanvas(src: string) {
  return new Promise<HTMLCanvasElement>((ok, no) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, W / im.width, H / im.height);
      const c = newCanvas();
      ctx2d(c).drawImage(im, 0, 0, im.width * k, im.height * k);
      ok(c);
    };
    im.onerror = () => no(new Error("이미지를 읽을 수 없습니다."));
    im.src = src;
  });
}

/**
 * 가져온 레이어는 기존 그림을 덮어쓰지 않고 새 대상 하나에 모읍니다.
 * 반환한 노드를 컷에 붙이고, 캔버스는 레이어 저장소에 넣으면 됩니다.
 */
export function importedToNodes(title: string, items: Imported[]) {
  const target: LayerNode = {
    id: uid("t"), parentId: null, kind: "target", name: title, targetKind: "effect",
    visible: true, locked: false, opacity: 1, blend: "source-over",
  };
  const nodes: LayerNode[] = [target];
  const canvases: [string, HTMLCanvasElement][] = [];
  const groups = [...new Set(items.map((i) => i.group))];
  for (const g of groups) {
    const mine = items.filter((i) => i.group === g);
    const made = makePart(target.id, g, mine.map((i) => i.name));
    nodes.push(...made);
    made.slice(1).forEach((n, i) => {
      const item = mine[i];
      if (item) canvases.push([n.id, item.canvas]);
    });
  }
  return { nodes, canvases };
}

/** Electron(Python 포맷 엔진)으로 보낼 레이어 목록. 아래 → 위. */
export function layersForExport(cut: Cut, layers: LayerStore) {
  const out: { name: string; data: string }[] = [];
  const walk = (parentId: string | null, path: string[]) => {
    for (const n of childrenOf(cut.nodes, parentId)) {
      if (n.kind !== "layer") {
        walk(n.id, [...path, n.name]);
        if (n.targetKind === "dialogue" && n.visible && cut.bubbles.length)
          out.push({ name: `${n.name} - 말풍선`, data: bubbleLayer(cut).toDataURL() });
        continue;
      }
      const c = layers.get(n.id);
      if (c && leafState(cut.nodes, n.id).visible) out.push({ name: [...path, n.name].join(" - "), data: c.toDataURL() });
    }
  };
  walk(null, []);
  if (!out.length) out.push({ name: "빈 레이어", data: newCanvas().toDataURL() });
  return out;
}

export function exportPng(cut: Cut, layers: LayerStore) {
  flatten(cut, layers).toBlob((b) => b && download(b, `${cut.name}.png`), "image/png");
}

/** 장면 전체를 세로 스크롤 한 장으로 저장 (컷 간격 포함) */
export function exportScenePng(scene: Scene, layers: LayerStore, gap: number) {
  const n = scene.cuts.length;
  if (!n) return;
  const c = newCanvas(W, n * H + (n - 1) * gap);
  const x = ctx2d(c);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  scene.cuts.forEach((cut, i) => x.drawImage(flatten(cut, layers), 0, i * (H + gap)));
  c.toBlob((b) => b && download(b, `${scene.name}.png`), "image/png");
}
