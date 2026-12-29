// 펜 버튼·우클릭 원형 메뉴
import { useEffect } from "react";
import { Brush, Eraser, FlipHorizontal2, Lasso, MessageSquareText, PaintBucket, Redo2, Undo2, type LucideIcon } from "lucide-react";
import { useStudio } from "./store";

export function RadialMenu({ at, onClose }: { at: { x: number; y: number }; onClose: () => void }) {
  const s = useStudio();
  const items: { label: string; icon: LucideIcon; run: () => void; on?: boolean }[] = [
    { label: "브러시", icon: Brush, run: () => s.setTool("brush"), on: s.tool === "brush" },
    { label: "지우개", icon: Eraser, run: () => s.setTool("eraser"), on: s.tool === "eraser" },
    { label: "채우기", icon: PaintBucket, run: () => s.setTool("fill"), on: s.tool === "fill" },
    { label: "다시 실행", icon: Redo2, run: () => void s.redo() },
    { label: "좌우 반전", icon: FlipHorizontal2, run: () => s.setFlip((f) => !f), on: s.flip },
    { label: "실행취소", icon: Undo2, run: () => void s.undo() },
    { label: "대사", icon: MessageSquareText, run: () => s.setTool("text"), on: s.tool === "text" },
    { label: "올가미", icon: Lasso, run: () => s.setTool("lasso"), on: s.tool === "lasso" },
  ];
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const R = 78;
  const x = Math.max(R + 40, Math.min(innerWidth - R - 40, at.x));
  const y = Math.max(R + 40, Math.min(innerHeight - R - 40, at.y));
  return (
    <div
      className="fixed inset-0 z-40"
      onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    >
      <div role="menu" aria-label="원형 메뉴" className="absolute size-[220px] -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}>
        <span className="absolute left-[102px] top-[102px] size-4 rounded-full border-2 border-primary bg-card" />
        {items.map((it, i) => {
          const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <button
              key={it.label} role="menuitem" type="button" title={it.label}
              onClick={() => { it.run(); onClose(); }}
              className={`absolute flex size-14 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full border text-[10px] leading-none shadow-md transition-transform hover:scale-110 ${it.on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary"}`}
              style={{ left: 110 + Math.cos(a) * R, top: 110 + Math.sin(a) * R }}
            >
              <it.icon className="size-4" />
              {it.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
