// 작업실 상태: 원고, 선택, 도구, 실행취소 기록, 자동 저장
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ctx2d, newCanvas, type LayerStore } from "./render";
import * as db from "./storage";
import {
  H, W, allCuts, childrenOf, drawLeaf, sampleDoc, uid,
  leafState, type Bubble, type Cut, type Doc, type Scene,
} from "./types";
import { detectShape } from "./dialogue";

declare global {
  interface Window {
    webtoon?: {
      exportLayers: (layers: { name: string; data: string }[]) => Promise<void>;
      importFile: () => Promise<{ name: string; data: string }[]>;
      openAi: (url: string) => Promise<void>;
      comfy: (workflow: unknown) => Promise<unknown>;
      bridge?: (url: string, pack: { images: string[]; text: string }) => Promise<boolean>; onAiImage: (fn: (url: string) => void) => () => void;
    };
  }
}

export type Tool = "brush" | "eraser" | "lasso" | "fill" | "text" | "picker" | "cut" | "bubble";
export const TOOLS: Record<Tool, string> = {
  brush: "브러시", eraser: "지우개", lasso: "올가미", fill: "채우기", text: "대사", picker: "스포이드", cut: "컷 선", bubble: "말풍선 이동",
};
export const BEGINNER_TOOLS: Tool[] = ["brush", "eraser", "fill", "text", "bubble"];
export const PENS: Record<string, { min: number; alpha: number; smooth: number }> = {
  G펜: { min: 0.1, alpha: 1, smooth: 0.5 },
  둥근펜: { min: 0.8, alpha: 1, smooth: 0.4 },
  연필: { min: 0.5, alpha: 0.45, smooth: 0.2 },
  먹선: { min: 0.35, alpha: 1, smooth: 0.7 },
};

export interface Workspace {
  view: "both" | "edit" | "preview";
  swap: boolean;
  ratio: number;
  mode: "beginner" | "expert";
  leftHanded: boolean;
  gap: number;
  phone: boolean;
  onion: boolean;
  autosave: boolean;
}
const WS_DEFAULT: Workspace = {
  view: "both", swap: false, ratio: 32, mode: "beginner", leftHanded: false, gap: 60, phone: false, onion: false, autosave: true,
};
const loadWs = (): Workspace => {
  try {
    return { ...WS_DEFAULT, ...(JSON.parse(localStorage.getItem("workspace") ?? "{}") as Partial<Workspace>) };
  } catch {
    return WS_DEFAULT;
  }
};

interface Sel { sceneId: string; cutId: string; nodeId: string | null; bubbleId: string | null }
type Entry =
  | { label: string; kind: "pixel"; cutId: string; nodeId: string; data: ImageData | null }
  | { label: string; kind: "doc"; doc: Doc; sel: Sel }
  | { label: string; kind: "group"; entries: Entry[] };

export type SaveState = "saved" | "dirty" | "saving" | "error" | "off";
const LIMIT = 30;

const defaultNode = (cut: Cut | undefined) => {
  if (!cut) return null;
  const ch = childrenOf(cut.nodes, null).find((n) => n.targetKind === "character");
  return drawLeaf(cut.nodes, ch?.id ?? null)?.id ?? cut.nodes.find((n) => n.kind === "layer")?.id ?? null;
};
const firstSel = (doc: Doc): Sel => {
  const scene = doc.scenes[0];
  const cut = scene?.cuts[0];
  return { sceneId: scene?.id ?? "", cutId: cut?.id ?? "", nodeId: defaultNode(cut), bubbleId: null };
};

function useStudioState() {
  const [doc, setDocState] = useState<Doc>(sampleDoc);
  const docRef = useRef(doc);
  const [sel, setSelState] = useState<Sel>(() => firstSel(doc));
  const selRef = useRef(sel);
  const [ws, setWs] = useState<Workspace>(loadWs);
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState("#1b1b1f");
  const [size, setSize] = useState(8);
  const [pen, setPen] = useState("G펜");
  const [zoom, setZoom] = useState(0.55);
  const [flip, setFlip] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [focus, setFocus] = useState(false);
  const [dock, setDock] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [versions, setVersions] = useState<Record<string, number>>({});
  const [histTick, setHistTick] = useState(0);

  const layers = useRef<LayerStore>(new Map()).current;
  const past = useRef<Entry[]>([]);
  const future = useRef<Entry[]>([]);
  const dirtyLayers = useRef(new Set<string>());
  const [dirtyTick, setDirtyTick] = useState(0);
  const revision = useRef(0);
  const saving = useRef<Promise<void> | null>(null);

  const setDoc = useCallback((d: Doc) => { docRef.current = d; setDocState(d); }, []);
  const setSel = useCallback((patch: Partial<Sel>) => {
    selRef.current = { ...selRef.current, ...patch };
    setSelState(selRef.current);
  }, []);
  const markDirty = useCallback(() => { revision.current++; setSaveState((s) => (s === "off" ? s : "dirty")); setDirtyTick((t) => t + 1); }, []);
  const bump = useCallback((cutId: string) => setVersions((v) => ({ ...v, [cutId]: (v[cutId] ?? 0) + 1 })), []);

  // ----- 현재 선택 (없어진 항목은 가까운 것으로 대체) -----
  const scene: Scene | undefined = doc.scenes.find((s) => s.id === sel.sceneId) ?? doc.scenes[0];
  const cut: Cut | undefined = scene?.cuts.find((c) => c.id === sel.cutId) ?? scene?.cuts[0];
  const leaf = cut ? drawLeaf(cut.nodes, sel.nodeId) : null;

  const selectScene = useCallback((sceneId: string) => {
    const s = docRef.current.scenes.find((x) => x.id === sceneId);
    const c = s?.cuts[0];
    setSel({ sceneId, cutId: c?.id ?? "", nodeId: defaultNode(c), bubbleId: null });
  }, [setSel]);
  const selectCut = useCallback((cutId: string) => {
    const s = docRef.current.scenes.find((x) => x.cuts.some((c) => c.id === cutId));
    const c = s?.cuts.find((x) => x.id === cutId);
    if (!s || !c) return;
    if (selRef.current.cutId === cutId && selRef.current.sceneId === s.id) return;
    setSel({ sceneId: s.id, cutId, nodeId: defaultNode(c), bubbleId: null });
  }, [setSel]);

  // ----- 실행취소 기록 -----
  const push = useCallback((e: Entry) => {
    past.current.push(e);
    if (past.current.length > LIMIT) past.current.shift();
    future.current = [];
    setHistTick((t) => t + 1);
  }, []);

  /** 구조(트리·말풍선·작품 정보) 변경. record=false 면 기록 없이 덮어씁니다(끌기 도중). */
  const updateDoc = useCallback((label: string, fn: (d: Doc) => Doc, record = true) => {
    const before = docRef.current;
    const next = fn(before);
    if (next === before) return;
    if (record) push({ label, kind: "doc", doc: before, sel: selRef.current });
    setDoc(next);
    markDirty();
  }, [push, setDoc, markDirty]);

  const updateCut = useCallback((label: string, cutId: string, fn: (c: Cut) => Cut, record = true) => {
    updateDoc(label, (d) => {
      let changed = false;
      const scenes = d.scenes.map((s) => {
        const i = s.cuts.findIndex((c) => c.id === cutId);
        const old = s.cuts[i];
        if (!old) return s;
        const next = fn(old);
        if (next === old) return s;
        changed = true;
        return { ...s, cuts: s.cuts.map((c) => (c.id === cutId ? next : c)) };
      });
      return changed ? { ...d, scenes } : d;
    }, record);
    bump(cutId);
  }, [updateDoc, bump]);

  const ensureLayer = useCallback((nodeId: string) => {
    let c = layers.get(nodeId);
    if (!c) { c = newCanvas(); layers.set(nodeId, c); }
    return c;
  }, [layers]);

  const snapshot = useCallback((nodeId: string): ImageData | null => {
    const c = layers.get(nodeId);
    return c ? ctx2d(c).getImageData(0, 0, W, H) : null;
  }, [layers]);

  /** 여러 레이어와 구조를 함께 바꾸고, 실행 취소 한 번에 되돌립니다. */
  const editGroup = (label: string, cutId: string, nodeIds: string[], fn: (d: Doc) => Doc, pixels: () => void) => {
    const entries: Entry[] = nodeIds.map((nodeId) => ({ label, kind: "pixel", cutId, nodeId, data: snapshot(nodeId) }));
    entries.push({ label, kind: "doc", doc: docRef.current, sel: selRef.current });
    pixels();
    updateDoc(label, fn, false);
    nodeIds.forEach((id) => dirtyLayers.current.add(id));
    bump(cutId);
    push({ label, kind: "group", entries });
  };

  /** 픽셀을 바꾸기 직전에 호출합니다. */
  const recordPixels = useCallback((label: string, cutId: string, nodeId: string) => {
    push({ label, kind: "pixel", cutId, nodeId, data: snapshot(nodeId) });
  }, [push, snapshot]);

  /** 픽셀을 바꾼 뒤 호출합니다(미리보기 갱신 + 자동 저장 예약). */
  const touch = useCallback((cutId: string, nodeId?: string) => {
    if (nodeId) dirtyLayers.current.add(nodeId);
    bump(cutId);
    markDirty();
  }, [bump, markDirty]);

  const apply: (e: Entry) => Entry = useCallback((e: Entry): Entry => {
    if (e.kind === "group") return { ...e, entries: [...e.entries].reverse().map((x): Entry => apply(x)) };
    if (e.kind === "pixel") {
      const inverse: Entry = { ...e, data: snapshot(e.nodeId) };
      if (e.data) ctx2d(ensureLayer(e.nodeId)).putImageData(e.data, 0, 0);
      else layers.delete(e.nodeId);
      touch(e.cutId, e.nodeId);
      return inverse;
    }
    const inverse: Entry = { ...e, doc: docRef.current, sel: selRef.current };
    setDoc(e.doc);
    setSel(e.sel);
    for (const c of allCuts(e.doc)) bump(c.id);
    markDirty();
    return inverse;
  }, [snapshot, ensureLayer, layers, touch, setDoc, setSel, bump, markDirty]);

  const undo = useCallback(() => {
    const e = past.current.pop();
    if (!e) return false;
    future.current.push(apply(e));
    setHistTick((t) => t + 1);
    return true;
  }, [apply]);
  const redo = useCallback(() => {
    const e = future.current.pop();
    if (!e) return false;
    past.current.push(apply(e));
    setHistTick((t) => t + 1);
    return true;
  }, [apply]);
  /** 기록 목록에서 원하는 시점으로 이동 (index = 남길 작업 수) */
  const jumpTo = useCallback((index: number) => {
    while (past.current.length > index && undo());
    while (past.current.length < index && redo());
  }, [undo, redo]);

  // ----- 말풍선 -----
  const addBubble = useCallback((cutId: string, text: string, x: number, y: number, who = "") => {
    const b: Bubble = { id: uid("b"), who, text, x, y, shape: detectShape(text) };
    updateCut("말풍선 추가", cutId, (c) => ({ ...c, bubbles: [...c.bubbles, b] }));
    setSel({ bubbleId: b.id });
    return b;
  }, [updateCut, setSel]);
  const patchBubble = useCallback((cutId: string, id: string, patch: Partial<Bubble>, label = "말풍선 수정", record = true) => {
    updateCut(label, cutId, (c) => ({ ...c, bubbles: c.bubbles.map((b) => (b.id === id ? { ...b, ...patch } : b)) }), record);
  }, [updateCut]);
  const removeBubble = useCallback((cutId: string, id: string) => {
    updateCut("말풍선 삭제", cutId, (c) => ({ ...c, bubbles: c.bubbles.filter((b) => b.id !== id) }));
    if (selRef.current.bubbleId === id) setSel({ bubbleId: null });
  }, [updateCut, setSel]);

  // ----- 이미지 넣기 (붙여넣기·끌어놓기·AI 도킹) -----
  const placeImage = useCallback((src: string, nodeId?: string, label = "이미지 넣기") => new Promise<void>((ok, no) => {
    const s = selRef.current;
    const c = allCuts(docRef.current).find((x) => x.id === s.cutId);
    const target = nodeId ?? (c ? drawLeaf(c.nodes, s.nodeId)?.id : undefined);
    if (!c || !target) { toast.error("이미지를 넣을 레이어를 먼저 선택하세요."); ok(); return; }
    const state = leafState(c.nodes, target);
    if (!state.visible || state.locked) { toast.error("숨겨지거나 잠긴 레이어에는 이미지를 넣을 수 없습니다."); ok(); return; }
    const im = new Image();
    im.onload = () => {
      recordPixels(label, c.id, target);
      const k = Math.min(1, W / im.width, H / im.height);
      ctx2d(ensureLayer(target)).drawImage(im, 0, 0, im.width * k, im.height * k);
      touch(c.id, target);
      ok();
    };
    im.onerror = () => no(new Error("이미지를 읽을 수 없습니다."));
    im.src = src;
  }), [recordPixels, ensureLayer, touch]);

  // ----- 자동 저장과 복구 -----
  const saveNow = useCallback(async (): Promise<void> => {
    if (saving.current) { await saving.current; return saveNow(); }
    const ids = [...dirtyLayers.current];
    const captured = docRef.current;
    const version = revision.current;
    dirtyLayers.current.clear();
    setSaveState("saving");
    const job = (async () => {
      try {
        const put: [string, Blob][] = [];
        const remove: string[] = [];
        for (const id of ids) {
          const c = layers.get(id);
          if (!c) { remove.push(id); continue; }
          const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
          if (!blob) throw new Error("레이어 변환 실패");
          put.push([id, blob]);
        }
        await db.saveProject(captured, put, remove);
        setSavedAt(Date.now());
        setSaveState(revision.current === version ? "saved" : "dirty");
      } catch (e) {
        for (const id of ids) dirtyLayers.current.add(id);
        console.error(e);
        setSaveState("error");
        toast.error("저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.");
      } finally { saving.current = null; }
    })();
    saving.current = job;
    await job;
  }, [layers]);

  useEffect(() => {
    let alive = true;
    const crashed = localStorage.getItem("webtoon-session") === "open";
    localStorage.setItem("webtoon-session", "open");
    const close = () => localStorage.removeItem("webtoon-session");
    addEventListener("pagehide", close);
    (async () => {
      try {
        const saved = await db.loadDoc();
        if (saved?.doc && alive) {
          const ids = new Set(allCuts(saved.doc).flatMap((c) => c.nodes.map((n) => n.id)));
          const keys = await db.loadLayerKeys();
          const stale = keys.filter((k) => !ids.has(k));
          for (const k of keys) {
            if (!ids.has(k)) continue;
            const blob = await db.loadLayer(k);
            if (!blob) continue;
            const bmp = await createImageBitmap(blob);
            const c = newCanvas();
            ctx2d(c).drawImage(bmp, 0, 0);
            layers.set(k, c);
          }
          if (stale.length) await db.saveLayers([], stale);
          if (!alive) return;
          setDoc(saved.doc);
          setSel(firstSel(saved.doc));
          setSavedAt(saved.savedAt);
          for (const c of allCuts(saved.doc)) bump(c.id);
          if (crashed) toast.success("비정상 종료가 감지되어 마지막 자동 저장본을 복구했습니다.");
        }
      } catch (e) {
        console.error(e);
        toast.error("저장된 원고를 불러오지 못했습니다.");
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => { alive = false; removeEventListener("pagehide", close); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded || !dirtyTick || !ws.autosave) return;
    const t = setTimeout(() => void saveNow(), 1200);
    return () => clearTimeout(t);
  }, [dirtyTick, loaded, ws.autosave, saveNow]);

  /** 다른 작업 탭의 원고와 레이어로 교체합니다. */
  const openDoc = useCallback(async (next: Doc, images: [string, Blob][], nextSel?: Sel) => {
    const loadedImages: [string, HTMLCanvasElement][] = [];
    for (const [id, blob] of images) {
      const c = newCanvas();
      ctx2d(c).drawImage(await createImageBitmap(blob), 0, 0);
      loadedImages.push([id, c]);
    }
    const old = [...layers.keys()].filter((k) => !images.some(([id]) => id === k));
    await db.saveProject(next, images, old);
    layers.clear();
    for (const [id, c] of loadedImages) layers.set(id, c);
    past.current = [];
    future.current = [];
    dirtyLayers.current.clear();
    setDoc(next);
    setSel(nextSel ?? firstSel(next));
    for (const c of allCuts(next)) bump(c.id);
    setHistTick((t) => t + 1);
    setSaveState("saved");
  }, [layers, setDoc, setSel]);

  const resetAll = useCallback(async () => {
    await db.clearAll();
    layers.clear();
    past.current = [];
    future.current = [];
    dirtyLayers.current.clear();
    const d = sampleDoc();
    setDoc(d);
    setSel(firstSel(d));
    setVersions({});
    setHistTick((t) => t + 1);
    setSavedAt(null);
    setSaveState("saved");
  }, [layers, setDoc, setSel]);

  const patchWs = useCallback((patch: Partial<Workspace>) => setWs((w) => ({ ...w, ...patch })), []);
  const saveWorkspace = useCallback(() => {
    localStorage.setItem("workspace", JSON.stringify(ws));
    toast.success("작업 환경을 저장했습니다.");
  }, [ws]);

  const history = useMemo(
    () => ({ past: past.current.map((e) => e.label), future: [...future.current].reverse().map((e) => e.label) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [histTick],
  );

  return {
    doc, scene, cut, leaf, sel, setSel, selectScene, selectCut,
    ws, patchWs, saveWorkspace,
    tool, setTool, color, setColor, size, setSize, pen, setPen,
    zoom, setZoom, flip, setFlip, rotation, setRotation,
    focus, setFocus, dock, setDock, paletteOpen, setPaletteOpen, refOpen, setRefOpen, scriptOpen, setScriptOpen,
    layers, versions, ensureLayer, recordPixels, touch, updateDoc, updateCut,
    undo, redo, jumpTo, history,
    addBubble, patchBubble, removeBubble, placeImage,
    loaded, edits: dirtyTick, saveState: ws.autosave || saveState !== "dirty" ? saveState : ("off" as SaveState), savedAt, saveNow, resetAll, openDoc, editGroup,
  };
}

export type Studio = ReturnType<typeof useStudioState>;
const StudioContext = createContext<Studio | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const value = useStudioState();
  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio() {
  const s = useContext(StudioContext);
  if (!s) throw new Error("StudioProvider 안에서만 사용할 수 있습니다.");
  return s;
}
