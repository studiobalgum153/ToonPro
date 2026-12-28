// e.code 기준이라 한글 입력 상태에서도 동작합니다.
export const DEFAULTS = {
  KeyB:'brush', KeyE:'eraser', KeyL:'lasso', KeyG:'fill', KeyT:'text', KeyI:'picker', KeyU:'cut',
  'Ctrl+KeyZ':'undo', 'Ctrl+Shift+KeyZ':'redo', 'Ctrl+Equal':'zoomIn', 'Ctrl+Minus':'zoomOut',
  BracketLeft:'smaller', BracketRight:'bigger', 'Alt+BracketLeft':'layerDown', 'Alt+BracketRight':'layerUp',
};
export function loadMap() {
  try { return JSON.parse(localStorage.getItem('keys')) || DEFAULTS; } catch { return DEFAULTS; }
}
export const combo = e => (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code;
