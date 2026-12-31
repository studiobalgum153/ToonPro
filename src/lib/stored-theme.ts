// 작업실 밖 화면(로그인 등)에서도 작가가 고른 테마를 그대로 씁니다.
const CLASSES: Record<string, string[]> = { dark: ['dark'], mid: ['theme-mid'], light: [], color: ['theme-color'] };
export function applyStoredTheme() {
  let v = 'dark';
  try { v = localStorage.getItem('theme') ?? 'dark'; } catch { /* 저장 불가 환경 */ }
  const root = document.documentElement;
  root.classList.remove('dark', 'theme-mid', 'theme-color');
  root.classList.add(...(CLASSES[v] ?? ['dark']));
}
