// 편집 창: 선택한 컷을 그리는 캔버스 (기존 Canvas.jsx 의 도구를 장면 트리에 맞게 이식)
import { Marks } from './StoryPanel';
import { Guides } from './StageInspector';
import { PanelOverlay } from './PanelTool';
import { BubbleOverlay } from './BubbleOverlay';
import { SelectOverlay } from './SelectTool';
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { toast } from "sonner";
import { compositeCut, ctx2d, hitBubble, newCanvas } from "./render";
import { RadialMenu } from "./RadialMenu";
import { PENS, useStudio } from "./store";
import { H, W, leafState } from "./types";

interface Pt { x: number; y: number }
interface Drag {
  mode: "pan" | "draw" | "bubble";
  x: number; y: number;
  last: Pt; start: Pt; path: Pt[];
  base: ImageData | null;
  nodeId: string;
  bubbleId: string;
  off: Pt;
  moved: boolean;
  id?: number; // 이 획을 시작한 손가락·펜. 다른 입력은 끼어들 수 없습니다.
  type?: string;
  before?: ImageData; // 손가락으로 긋던 중 펜이 닿으면 되돌릴 원본
}

export function Canvas() {
  const s = useStudio();
  const { cut, scene, leaf, layers, tool, color, size, pen, zoom, flip, rotation, sel, ws } = s;
  const display = useRef<HTMLCanvasElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const space = useRef(false);
  const drag = useRef<Drag | null>(null);
  // 펜을 한 번이라도 쓰면 손가락은 화면 이동만 하고, 펜 직후의 터치(손바닥)는 무시합니다.
  const penSeen = useRef(false);
  const penAt = useRef(-1e9);
  const lastType = useRef("mouse");
  const onion = useRef<HTMLCanvasElement | null>(null);
  const [typing, setTyping] = useState<(Pt & { cx: number; cy: number }) | null>(null);
  const [radial, setRadial] = useState<Pt | null>(null);

  const cutIndex = scene && cut ? scene.cuts.indexOf(cut) : -1;
  const prev = ws.onion && scene && cutIndex > 0 ? scene.cuts[cutIndex - 1] : undefined;
  const prevVersion = prev ? s.versions[prev.id] : undefined;

  // 직전 컷 어니언 스킨 (시선·동선 연결용)
  useEffect(() => {
    if (!prev) { onion.current = null; return; }
    const c = newCanvas();
    compositeCut(ctx2d(c), prev, layers, { paper: false });
    onion.current = c;
  }, [prev, prevVersion, layers]);

  const latest = useRef({ cut, bubbleId: sel.bubbleId });
  latest.current = { cut, bubbleId: sel.bubbleId };

  const redraw = useCallback(() => {
    const c = display.current;
    const cur = latest.current.cut;
    if (!c || !cur) return;
    const x = ctx2d(c);
    compositeCut(x, cur, layers, { selectedBubble: latest.current.bubbleId });
    if (onion.current) { x.save(); x.globalAlpha = 0.28; x.drawImage(onion.current, 0, 0); x.restore(); }
    const d = drag.current;
    if (d?.mode === "draw" && d.path.length > 1 && d.base === null && d.nodeId === "lasso") {
      x.save();
      x.setLineDash([8, 6]); x.strokeStyle = "#2f7fc1"; x.lineWidth = 2;
      x.beginPath(); d.path.forEach((p) => x.lineTo(p.x, p.y)); x.closePath(); x.stroke();
      x.restore();
    }
  }, [layers]);

  const version = cut ? s.versions[cut.id] : 0;
  useEffect(() => { redraw(); }, [redraw, cut, version, sel.bubbleId, prev, prevVersion, s.loaded]);

  // 붙여넣기 → 현재 레이어에 넣기 (기존 동작 유지)
  const { placeImage } = s;
  const fromFile = useCallback((file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    const r = new FileReader();
    r.onload = () => { if (typeof r.result === "string") void placeImage(r.result).catch((e: Error) => toast.error(e.message)); };
    r.readAsDataURL(file);
  }, [placeImage]);
  useEffect(() => {
    const insert = (e: Event) => { void placeImage((e as CustomEvent<string>).detail, undefined, "AI 이미지 넣기").catch((er: Error) => toast.error(er.message)); };
    const paste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      fromFile(e.clipboardData?.files[0]);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement | null)?.closest("input, textarea, button, [role=dialog]")) return;
      e.preventDefault(); space.current = true;
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    const hand = (e: Event) => { space.current = (e as CustomEvent<boolean>).detail; };
    addEventListener("tp-hand", hand);
    addEventListener("insert-image", insert); addEventListener("paste", paste);
    addEventListener("keydown", down); addEventListener("keyup", up);
    return () => {
      removeEventListener("insert-image", insert); removeEventListener("paste", paste);
      removeEventListener("keydown", down); removeEventListener("keyup", up);
    };
  }, [placeImage, fromFile]);

  // 휠·트랙패드 핀치: 감도는 이동량에 비례하고 커서 아래 위치를 유지합니다.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const { setZoom } = s;
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.altKey) return; // 일반 휠은 세로 원고 스크롤
      e.preventDefault();
      const z = zoomRef.current;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const next = Math.max(.15, Math.min(4, z * Math.exp(-dy * .0015)));
      const before = paper.current?.getBoundingClientRect();
      if (!before) return;
      const anchor = { x: (e.clientX-before.left)/before.width, y: (e.clientY-before.top)/before.height };
      zoomRef.current = next;
      setZoom(next);
      requestAnimationFrame(() => {
        const after = paper.current?.getBoundingClientRect();
        if (after) { el.scrollLeft += after.left + anchor.x*after.width - e.clientX; el.scrollTop += after.top + anchor.y*after.height - e.clientY; }
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [setZoom]);

  /** 화면 좌표 → 원고 좌표 (확대·회전·좌우 반전을 되돌림) */
  const point = (e: { clientX: number; clientY: number }): Pt => {
    const r = paper.current?.getBoundingClientRect();
    if (!r) return { x: -1, y: -1 };
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const a = (-rotation * Math.PI) / 180;
    let rx = dx * Math.cos(a) - dy * Math.sin(a);
    const ry = dx * Math.sin(a) + dy * Math.cos(a);
    if (flip) rx = -rx;
    return { x: rx / zoom + W / 2, y: ry / zoom + H / 2 };
  };

  function floodFill(p: Pt, nodeId: string) {
    if (!cut) return;
    const m = newCanvas();
    compositeCut(ctx2d(m), cut, layers);
    const src = ctx2d(m).getImageData(0, 0, W, H).data;
    const c = ctx2d(s.ensureLayer(nodeId));
    const out = c.getImageData(0, 0, W, H);
    const start = (p.y | 0) * W + (p.x | 0);
    const ref = [src[start * 4] ?? 0, src[start * 4 + 1] ?? 0, src[start * 4 + 2] ?? 0];
    const seen = new Uint8Array(W * H);
    const stack = [start];
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    while (stack.length) {
      const n = stack.pop() ?? -1;
      if (n < 0 || n >= W * H || seen[n]) continue;
      seen[n] = 1;
      if (ref.some((v, k) => Math.abs(v - (src[n * 4 + k] ?? 0)) > 40)) continue;
      out.data.set([rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0, 255], n * 4);
      stack.push(n - W, n + W);
      if (n % W) stack.push(n - 1);
      if (n % W < W - 1) stack.push(n + 1);
    }
    c.putImageData(out, 0, 0);
  }

  function onDown(e: RPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !cut) return;
    const pen_ = e.pointerType === "pen", touch = e.pointerType === "touch";
    if (pen_) { penSeen.current = true; penAt.current = e.timeStamp; }
    if (touch && e.timeStamp - penAt.current < 500) return;
    const active = drag.current;
    if (active) {
      if (!(pen_ && active.type === "touch")) return; // 첫 입력이 끝날 때까지 다른 손길은 무시
      if (active.before) { ctx2d(s.ensureLayer(active.nodeId)).putImageData(active.before, 0, 0); s.touch(cut.id, active.nodeId); }
      drag.current = null;
      redraw();
    }
    lastType.current = e.pointerType;
    setRadial(null);
    const p = point(e);
    const blank = { id: e.pointerId, type: e.pointerType, last: p, start: p, path: [p], base: null, nodeId: "", bubbleId: "", off: { x: 0, y: 0 }, moved: false, x: e.clientX, y: e.clientY };
    if (space.current || (touch && penSeen.current)) {
      drag.current = { ...blank, mode: "pan" };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return;
    const dctx = display.current ? ctx2d(display.current) : null;
    if (tool === "picker" && dctx) {
      const d = dctx.getImageData(p.x, p.y, 1, 1).data;
      s.setColor("#" + [d[0], d[1], d[2]].map((v) => (v ?? 0).toString(16).padStart(2, "0")).join(""));
      return;
    }
    if (tool === "bubble" && dctx) {
      const b = hitBubble(dctx, cut, p.x, p.y);
      s.setSel({ bubbleId: b?.id ?? null });
      if (b) {
        drag.current = { ...blank, mode: "bubble", bubbleId: b.id, off: { x: p.x - b.x, y: p.y - b.y } };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (tool === "text") { e.preventDefault(); setTyping({ ...p, cx: e.clientX, cy: e.clientY }); return; }
    if (!leaf) { toast.info("오른쪽 트리에서 그릴 레이어(선화·밑색·명암)를 선택하세요."); return; }
    const st = leafState(cut.nodes, leaf.id);
    if (!st.visible) { toast.info(`'${leaf.name}' 레이어가 숨겨져 있습니다. 눈 아이콘을 켜세요.`); return; }
    if (st.locked) { toast.info(`'${leaf.name}' 레이어가 잠겨 있습니다.`); return; }
    if (tool === "fill") {
      s.recordPixels("채우기", cut.id, leaf.id);
      floodFill(p, leaf.id);
      s.touch(cut.id, leaf.id);
      return;
    }
    if (tool === "lasso") {
      drag.current = { ...blank, mode: "draw", nodeId: "lasso" };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    s.recordPixels(tool === "eraser" ? "지우개" : tool === "cut" ? "컷 선" : `브러시 (${pen})`, cut.id, leaf.id);
    const c = ctx2d(s.ensureLayer(leaf.id));
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { ...blank, mode: "draw", nodeId: leaf.id, base: tool === "cut" ? c.getImageData(0, 0, W, H) : null, ...(touch && { before: c.getImageData(0, 0, W, H) }) };
    stroke(drag.current, p, e.pressure);
    redraw();
  }

  function stroke(d: Drag, raw: Pt, pressure: number) {
    const c = ctx2d(s.ensureLayer(d.nodeId));
    const b = PENS[pen] ?? { min: 0.5, alpha: 1, smooth: 0.4 };
    const k = tool === "cut" ? 0 : Number(localStorage.getItem('tp.smooth') ?? b.smooth);
    const p = { x: raw.x + (d.last.x - raw.x) * k, y: raw.y + (d.last.y - raw.y) * k };
    if (tool === "cut" && d.base) c.putImageData(d.base, 0, 0);
    c.save();
    c.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    c.globalAlpha = tool === "brush" ? b.alpha : 1;
    c.strokeStyle = color; c.lineCap = "round"; c.lineJoin = "round";
    c.lineWidth = tool === "cut" ? size : size * (b.min + (1 - b.min) * (pressure || 0.5) * 1.5);
    c.beginPath();
    const from = tool === "cut" ? d.start : d.last;
    c.moveTo(from.x, from.y); c.lineTo(p.x, p.y); c.stroke();
    c.restore();
    d.last = p;
  }

  function onMove(e: RPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "pen") penAt.current = e.timeStamp; // 펜이 화면 가까이 떠 있는 동안도 포함
    const d = drag.current;
    if (!d || !cut || d.id !== e.pointerId) return;
    if (d.mode === "pan") {
      if (scroll.current) { scroll.current.scrollLeft -= e.clientX - d.x; scroll.current.scrollTop -= e.clientY - d.y; }
      d.x = e.clientX; d.y = e.clientY;
      return;
    }
    const raw = point(e);
    if (d.mode === "bubble") {
      const x = Math.round(Math.max(0, Math.min(W, raw.x - d.off.x)));
      const y = Math.round(Math.max(0, Math.min(H, raw.y - d.off.y)));
      s.patchBubble(cut.id, d.bubbleId, { x, y }, "말풍선 이동", !d.moved);
      d.moved = true;
      return;
    }
    if (d.nodeId === "lasso") d.path.push(raw);
    else stroke(d, raw, e.pressure);
    redraw();
  }

  function onUp(e: RPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "pen") penAt.current = e.timeStamp;
    const d = drag.current;
    if (d && d.id !== e.pointerId) return; // 손바닥을 떼도 펜의 획은 끊지 않습니다.
    drag.current = null;
    if (!d || d.mode !== "draw" || !cut) return;
    if (d.nodeId === "lasso") {
      if (leaf && d.path.length > 2) {
        s.recordPixels("올가미 채우기", cut.id, leaf.id);
        const c = ctx2d(s.ensureLayer(leaf.id));
        c.fillStyle = color; c.beginPath(); d.path.forEach((p) => c.lineTo(p.x, p.y)); c.fill();
        s.touch(cut.id, leaf.id);
      } else redraw();
      return;
    }
    s.touch(cut.id, d.nodeId);
  }

  function putText(value: string) {
    if (value.trim() && typing && cut) s.addBubble(cut.id, value.trim(), Math.round(typing.x), Math.round(typing.y));
    setTyping(null);
  }

  const cursor = tool === "bubble" ? "move" : tool === "text" ? "text" : "crosshair";

  return (
    <div
      ref={scroll}
      data-testid="canvas-scroll"
      className="relative min-h-0 flex-1 touch-none overflow-auto bg-desk p-16"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onContextMenu={(e) => { e.preventDefault(); if (lastType.current === "touch" || drag.current) return; setRadial({ x: e.clientX, y: e.clientY }); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); fromFile(e.dataTransfer.files[0]); }}
    >
      <div
        ref={paper}
        className="relative mx-auto bg-white shadow-md outline outline-1 outline-primary"
        style={{ width: W * zoom, height: H * zoom, cursor, transform: `rotate(${rotation}deg) scaleX(${flip ? -1 : 1})`, transition: "none" }}
      >
        <canvas ref={display} width={W} height={H} data-testid="edit-canvas" aria-label="편집 캔버스" className="absolute inset-0 size-full" />
        <Marks />
        <Guides />
        <BubbleOverlay/><SelectOverlay/><PanelOverlay />
      </div>
      {!cut && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">이 장면에는 컷이 없습니다. 오른쪽 트리에서 컷을 추가하세요.</p>}
      {typing && (
        <input
          type="text" autoFocus placeholder="대사 입력 후 Enter" aria-label="대사 입력"
          className="fixed z-30 w-56 rounded-md border border-primary bg-card px-2 py-1 text-sm shadow-lg outline-hidden"
          style={{ left: typing.cx, top: typing.cy }}
          onPointerDown={(e) => e.stopPropagation()} onBlur={() => setTyping(null)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && !e.nativeEvent.isComposing) putText(e.currentTarget.value);
            if (e.key === "Escape") setTyping(null);
          }}
        />
      )}
      {radial && <RadialMenu at={radial} onClose={() => setRadial(null)} />}
    </div>
  );
}
