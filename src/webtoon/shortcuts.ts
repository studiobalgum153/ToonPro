// e.code 기준이라 한글 입력 상태에서도 동작합니다.
export const DEFAULTS: Record<string, string> = {
  KeyB: "brush", KeyE: "eraser", KeyL: "lasso", KeyG: "fill", KeyT: "text", KeyI: "picker", KeyU: "cut", KeyV: "bubble",
  "Ctrl+KeyZ": "undo", "Ctrl+Shift+KeyZ": "redo", "Ctrl+Equal": "zoomIn", "Ctrl+Minus": "zoomOut",
  BracketLeft: "smaller", BracketRight: "bigger", "Alt+BracketLeft": "layerDown", "Alt+BracketRight": "layerUp",
  // v4 작가 편의
  "Ctrl+KeyK": "settings", "Ctrl+Shift+KeyP": "palette", "Ctrl+KeyY": "redo", KeyP: "brush", "Ctrl+KeyS": "save", KeyH: "flip", "Shift+KeyR": "rotateRight", "Shift+KeyE": "rotateLeft",
  "Ctrl+Digit0": "resetView", "Shift+KeyF": "focus",
};

export const SHORTCUT_LABEL = (action: string, map: Record<string, string> = loadMap()) => {
  const key = Object.keys(map).find((k) => map[k] === action);
  if (!key) return "";
  return key
    .replace(/Key|Digit/g, "")
    .replace("BracketLeft", "[")
    .replace("BracketRight", "]")
    .replace("Equal", "+")
    .replace("Minus", "-");
};

export function loadMap(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem("keys-v2") ?? "null") as Record<string, string> | null;
    return saved ?? DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export const combo = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + e.code;
