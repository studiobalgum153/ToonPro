// 숨은 관제실: 비밀번호는 원문 대신 해시로 비교합니다. 데이터 권한은 서버의 관리자 로그인이 따로 지킵니다.
const { BrowserWindow, ipcMain } = require('electron');
const crypto = require('crypto');
const path = require('path');
const cfg = require('./toonpro.config.json');
const HASH = Buffer.from('553ca21a7913a11c848ac04c6e1b26cb4f49f23edf37dfa5b949351f6c003577', 'hex');
let win = null, fails = 0, lockedUntil = 0;

ipcMain.handle('tp:admin-open', (_e, password) => {
  if (Date.now() < lockedUntil) return false;
  if (!crypto.timingSafeEqual(crypto.scryptSync(String(password), 'toonpro-admin', 32), HASH)) {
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
ipcMain.handle('tp:device-code', () => require('./license.cjs').deviceCode());
