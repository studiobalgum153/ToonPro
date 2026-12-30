// e.code 기준이라 한글 입력 상태에서도 동작합니다.
export const DEFAULTS: Record<string, string> = {
  KeyB: "brush", KeyE: "eraser", KeyL: "lasso", KeyC: "cut", KeyG: "fill", KeyT: "text", KeyI: "picker", KeyV: "bubble",
  "Ctrl+KeyZ": "undo", "Ctrl+Shift+KeyZ": "redo", "Ctrl+Equal": "zoomIn", "Ctrl+Minus": "zoomOut",
  BracketLeft: "smaller", BracketRight: "bigger", "Alt+BracketLeft": "layerDown", "Alt+BracketRight": "layerUp",
  // v4 작가 편의
  "Ctrl+KeyK": "settings", "Ctrl+Shift+KeyP": "palette", "Ctrl+KeyY": "redo", KeyP: "pencil", "Ctrl+KeyS": "save", KeyH: "hand", "Shift+KeyH": "flip", KeyZ: "zoomIn", "Shift+KeyZ": "zoomOut", "Shift+KeyR": "rotateRight", "Shift+KeyE": "rotateLeft",
  "Ctrl+Digit0": "resetView", "Shift+KeyF": "focus",
};

// 툴바에서 숨긴 도구 (이 PC에 저장)
export const loadHidden = (): string[] => {
  try { return JSON.parse(localStorage.getItem("hidden-tools") ?? "[]") as string[]; } catch { return []; }
};
export const saveHidden = (ids: string[]) => {
  localStorage.setItem("hidden-tools", JSON.stringify(ids));
  dispatchEvent(new Event("tools-changed"));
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
    const saved = JSON.parse(localStorage.getItem("keys-v3") ?? "null") as Record<string, string> | null;
    return saved ?? DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export const combo = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + e.code;
