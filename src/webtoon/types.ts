// 원고 데이터 구조: 장면 > 컷 > 대상 > 부위 > 레이어(선화·밑색·명암)
export const W = 800;
export const H = 1200;

export type NodeKind = "target" | "part" | "layer";
export type TargetKind = "character" | "background" | "dialogue" | "effect";
export type BubbleShape = "normal" | "shout" | "question" | "whisper" | "thought" | "box" | "none";

export interface LayerNode {
  id: string;
  parentId: string | null;
  kind: NodeKind;
  name: string;
  targetKind?: TargetKind;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0~1
  blend: GlobalCompositeOperation;
}

export interface Bubble {
  id: string;
  who: string;
  text: string;
  x: number;
  y: number;
  shape: BubbleShape;
  /** 크기 배율, 글자색, 테두리 두께, 꼬리 끝(말풍선 중심 기준) */
  scale?: number;
  color?: string;
  stroke?: number;
  tail?: [number, number] | null;
}

export interface Cut {
  cast?: number[];
  who?: string[];
  id: string;
  name: string;
  done: boolean;
  /** 같은 부모 안에서는 배열 순서가 아래 → 위 */
  nodes: LayerNode[];
  bubbles: Bubble[];
  /** 콘티: 인물 위치(0~1), 배경, 인물별 행동, 상황 설명 */
  /** 그림 AI용 영어 프롬프트 */
  prompt?: string;
  marks?: Mark[];
  /** 콘티 러프 인물: x는 가로 중심, size는 높이 (0~1) */
  figures?: Figure[];
  place?: string;
  camera?: string;
  sfx?: string;
  bgId?: string;
  acts?: Record<string, string>;
  note?: string;
  shot?: string;
  angle?: string;
  sec?: number;
  panels?: Point[][];
  frame?: Frame;
}

export type Point = [number, number];
export interface Frame { width: number; color: string; line: "solid" | "rough" | "double"; gap: number; margin: number }

export interface Mark { id: string; charId: string; x: number; y: number; w: number; h: number; flip?: boolean; outfit?: string; item?: string }

export interface Figure { name: string; x: number; size: number; pose?: string }

export interface Scene {
  id: string;
  name: string;
  cuts: Cut[];
}

export interface Doc {
  cast?: string[];
  autoDraw?: boolean;
  version: 1;
  title: string;
  episode: string;
  deadline: string | null; // YYYY-MM-DD
  story?: string;
  plan?: import("./StoryStudio").Plan;
  scenes: Scene[];
}

export const TARGET_LABEL: Record<TargetKind, string> = {
  character: "캐릭터",
  background: "배경",
  dialogue: "대사",
  effect: "효과",
};

export const SHAPE_LABEL: Record<BubbleShape, string> = {
  normal: "기본",
  box: "나레이션",
  none: "투명 글자",
  shout: "외침",
  question: "물음",
  whisper: "속삭임",
  thought: "생각",
};

export const BLENDS: { value: GlobalCompositeOperation; label: string }[] = [
  { value: "source-over", label: "표준" },
  { value: "multiply", label: "곱하기" },
  { value: "screen", label: "스크린" },
  { value: "overlay", label: "오버레이" },
  { value: "darken", label: "어둡게" },
  { value: "lighten", label: "밝게" },
];

export const CHARACTER_PARTS = ["몸", "복장", "얼굴", "머리", "아이템"]; // 아래 → 위
export const PART_LAYERS = ["밑색", "명암", "선화"]; // 아래 → 위

let seq = 0;
export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const node = (
  kind: NodeKind,
  name: string,
  parentId: string | null,
  extra: Partial<LayerNode> = {},
): LayerNode => ({
  id: uid(kind[0] ?? "n"),
  parentId,
  kind,
  name,
  visible: true,
  locked: false,
  opacity: 1,
  blend: "source-over",
  ...extra,
});

export function makePart(parentId: string, name: string, layers: string[] = PART_LAYERS): LayerNode[] {
  const part = node("part", name, parentId);
  return [part, ...layers.map((l) => node("layer", l, part.id))];
}

/** 대상 템플릿: 캐릭터는 부위 5개, 배경·효과·대사는 단순 구성 */
export function makeTarget(targetKind: TargetKind, name: string): LayerNode[] {
  const target = node("target", name, null, { targetKind });
  if (targetKind === "character")
    return [target, ...CHARACTER_PARTS.flatMap((p) => makePart(target.id, p))];
  if (targetKind === "background") return [target, ...makePart(target.id, "배경")];
  if (targetKind === "effect") return [target, ...makePart(target.id, "효과", ["효과"])];
  return [target, ...makePart(target.id, "손글씨", ["손글씨"])];
}

export function makeCut(name: string, characters: string[] = ["캐릭터1"]): Cut {
  return {
    id: uid("cut"),
    name,
    done: false,
    nodes: [
      ...makeTarget("background", "배경"),
      ...characters.flatMap((c) => makeTarget("character", c)),
      ...makeTarget("effect", "효과"),
      ...makeTarget("dialogue", "대사"),
    ],
    bubbles: [],
  };
}

export function makeScene(name: string, cutCount = 1): Scene {
  return {
    id: uid("scene"),
    name,
    cuts: Array.from({ length: cutCount }, (_, i) => makeCut(`컷 ${i + 1}`)),
  };
}

export function sampleDoc(): Doc {
  const s1 = makeScene("장면 1 · 교실의 아침", 3);
  const s2 = makeScene("장면 2 · 옥상", 2);
  const add = (cut: Cut | undefined, who: string, text: string, x: number, y: number, shape: BubbleShape) =>
    cut?.bubbles.push({ id: uid("b"), who, text, x, y, shape });
  add(s1.cuts[0], "하늘", "오늘도 지각이다!", 520, 190, "shout");
  add(s1.cuts[1], "선생님", "거기, 누구니?", 250, 220, "question");
  add(s1.cuts[2], "하늘", "(들켰다…)", 540, 260, "thought");
  return { version: 1, title: "프로젝트 웹툰", episode: "1화", deadline: null, scenes: [s1, s2] };
}

// ---------- 트리 도우미 (순수 함수) ----------
export const childrenOf = (nodes: LayerNode[], parentId: string | null) =>
  nodes.filter((n) => n.parentId === parentId);

export function descendants(nodes: LayerNode[], id: string): LayerNode[] {
  const out: LayerNode[] = [];
  const walk = (pid: string) => {
    for (const n of nodes) if (n.parentId === pid) { out.push(n); walk(n.id); }
  };
  walk(id);
  return out;
}

export function ancestors(nodes: LayerNode[], id: string): LayerNode[] {
  const out: LayerNode[] = [];
  let cur = nodes.find((n) => n.id === id);
  while (cur?.parentId) {
    const pid: string = cur.parentId;
    cur = nodes.find((n) => n.id === pid);
    if (cur) out.push(cur);
  }
  return out;
}

/** 선택한 노드에서 실제로 그릴 레이어를 찾습니다(부위·대상을 고르면 그 안의 맨 위 레이어). */
export function drawLeaf(nodes: LayerNode[], id: string | null): LayerNode | null {
  if (!id) return null;
  const n = nodes.find((x) => x.id === id);
  if (!n) return null;
  if (n.kind === "layer") return n;
  const leaves = descendants(nodes, id).filter((x) => x.kind === "layer");
  return leaves[leaves.length - 1] ?? null;
}

/** 레이어가 실제로 보이고 편집 가능한지(상위 포함) */
export function leafState(nodes: LayerNode[], id: string) {
  const self = nodes.find((n) => n.id === id);
  const chain = self ? [self, ...ancestors(nodes, id)] : [];
  return {
    visible: chain.length > 0 && chain.every((n) => n.visible),
    locked: chain.some((n) => n.locked),
    opacity: chain.reduce((a, n) => a * n.opacity, 1),
  };
}

export function removeNode(nodes: LayerNode[], id: string): LayerNode[] {
  const drop = new Set([id, ...descendants(nodes, id).map((n) => n.id)]);
  return nodes.filter((n) => !drop.has(n.id));
}

/** 같은 부모 안에서 위(+1)·아래(-1)로 한 칸 이동 */
export function moveNode(nodes: LayerNode[], id: string, dir: 1 | -1): LayerNode[] {
  const self = nodes.find((n) => n.id === id);
  if (!self) return nodes;
  const sibs = nodes.filter((n) => n.parentId === self.parentId);
  const i = sibs.findIndex((n) => n.id === id);
  const other = sibs[i + dir];
  if (!other) return nodes;
  const out = [...nodes];
  const a = out.indexOf(self);
  const b = out.indexOf(other);
  out[a] = other;
  out[b] = self;
  return out;
}

/** 노드와 하위 전체를 복제합니다. 반환: [새 노드 목록, 원본 id → 새 id] */
export function cloneSubtree(nodes: LayerNode[], id: string, rename = true): [LayerNode[], Map<string, string>] {
  const self = nodes.find((n) => n.id === id);
  const map = new Map<string, string>();
  if (!self) return [[], map];
  const all = [self, ...descendants(nodes, id)];
  for (const n of all) map.set(n.id, uid(n.kind[0] ?? "n"));
  const copies = all.map((n) => ({
    ...n,
    id: map.get(n.id) ?? n.id,
    parentId: n.parentId && map.has(n.parentId) ? (map.get(n.parentId) ?? null) : n.parentId,
    name: n === self && rename ? `${n.name} 복사` : n.name,
  }));
  return [copies, map];
}

export function cloneCut(cut: Cut, name: string): [Cut, Map<string, string>] {
  const map = new Map<string, string>();
  for (const n of cut.nodes) map.set(n.id, uid(n.kind[0] ?? "n"));
  const nodes = cut.nodes.map((n) => ({
    ...n,
    id: map.get(n.id) ?? n.id,
    parentId: n.parentId ? (map.get(n.parentId) ?? null) : null,
  }));
  return [
    { ...cut, id: uid("cut"), name, done: false, nodes, ...(cut.marks && { marks: cut.marks.map((m) => ({ ...m, id: uid("mark") })) }), bubbles: cut.bubbles.map((b) => ({ ...b, id: uid("b") })) },
    map,
  ];
}

export const allCuts = (doc: Doc) => doc.scenes.flatMap((s) => s.cuts);

export function progress(doc: Doc) {
  const cuts = allCuts(doc);
  const done = cuts.filter((c) => c.done).length;
  return { done, total: cuts.length, percent: cuts.length ? Math.round((done / cuts.length) * 100) : 0 };
}

/** 마감까지 남은 날 수 (오늘 = 0, 지났으면 음수). 마감이 없으면 null */
export function daysLeft(deadline: string | null, today = new Date()): number | null {
  if (!deadline) return null;
  const [y, m, d] = deadline.split("-").map(Number);
  if (!y || !m || !d) return null;
  const end = Date.UTC(y, m - 1, d);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((end - now) / 86400000);
}

export function ddayLabel(left: number | null) {
  if (left === null) return "마감일 없음";
  if (left === 0) return "D-DAY";
  return left > 0 ? `D-${left}` : `D+${-left}`;
}
