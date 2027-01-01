// 숨은 관제실: 비밀번호는 원문 대신 해시로 비교합니다. 데이터 권한은 서버의 관리자 로그인이 따로 지킵니다.
const { BrowserWindow, ipcMain } = require('electron');
const crypto = require('crypto');
const path = require('path');
const cfg = require('./toonpro.config.json');
const PW_HASH = 'd5c15c7b2384dafa9aa25f291a507f9bf123ce6c7ed512796df18041b10815fa';
const KEY_HASH = 'ceea9d31b0dd7daf9a4a084cda17f6b68b647d8967f549c19107337febf442af';
let win = null, fails = 0, lockedUntil = 0;

ipcMain.handle('tp:admin-open', (_e, password) => {
  if (Date.now() < lockedUntil) return false;
  const actual = crypto.scryptSync(String(password), 'toonpro-admin', 32);
  if (![PW_HASH, KEY_HASH].some((h) => crypto.timingSafeEqual(actual, Buffer.from(h, 'hex')))) {
    if (++fails >= 5) { fails = 0; lockedUntil = Date.now() + 60000; }
    return false;
  }
  fails = 0;
  if (win) { win.focus(); return true; }
  win = new BrowserWindow({ width: 1280, height: 820, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'admin-preload.cjs'), contextIsolation: true, sandbox: true } });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'control-room.html'));
  return true;
});
ipcMain.handle('tp:admin-config', () => ({ url: cfg.supabaseUrl, key: cfg.supabaseKey }));
ipcMain.handle('tp:check-url', async (_e, url) => {
  if (!String(url).startsWith('https://')) return 'https 주소가 아닙니다';
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
    return res.ok ? '정상 ' + (Math.round(res.headers.get('content-length') / 1e6) || '?') + 'MB' : '오류 ' + res.status;
  } catch { return '연결 실패'; }
});
ipcMain.handle('tp:notice', () => require('./cloud.cjs').notice());
