// 정품 인증: PC 고유번호에 묶인 전자서명 키(오프라인 확인) + 7일 데모
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const PUBLIC = require('./license-key.cjs');
const DAYS = 7, DAY = 86400000;
const REG = 'HKCU\\Software\\ToonProStudio';
const FILE = path.join(process.env.ProgramData || 'C:\\ProgramData', 'ToonProStudio', 'state.json');

const reg = (args) => { try { return execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
function deviceCode() {
  const id = /MachineGuid\s+REG_SZ\s+(\S+)/.exec(reg(['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64']))?.[1];
  if (!id) throw new Error('PC 고유번호를 읽지 못했습니다.');
  const h = crypto.createHash('sha256').update('toonpro:' + id.toLowerCase()).digest('hex').toUpperCase();
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-');
}
// 하이픈·대소문자가 달라도 같은 기기 ID로 봅니다.
const normalizeId = (v) => String(v).replace(/[\s-]/g, '').toUpperCase();
function verify(key, device, now, publicJwk = PUBLIC) {
  const [prefix, payload, sig, ...extra] = String(key).replace(/\s/g, '').split('.');
  if (prefix !== 'TP1' || !payload || !sig || extra.length) return null;
  const ok = crypto.verify('sha256', Buffer.from(payload), { key: crypto.createPublicKey({ key: publicJwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
  if (!ok) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url'));
  if (normalizeId(data.device) !== normalizeId(device) || (data.until !== null && !(Date.parse(data.until) > now))) return null;
  return data;
}
// 지우고 다시 설치해도 남도록 프로그램 폴더 밖 두 곳에 기록합니다.
function load() {
  const read = (text) => { try { return JSON.parse(Buffer.from(text, 'base64').toString()); } catch { return null; } };
  let file = null;
  try { file = read(fs.readFileSync(FILE, 'utf8')); } catch { /* 처음 실행 */ }
  const saved = [file, read(/state\s+REG_SZ\s+(\S+)/.exec(reg(['query', REG, '/v', 'state']))?.[1] || '')].filter(Boolean);
  const now = Date.now();
  return {
    installedAt: Math.min(now, ...saved.map((s) => s.installedAt || now)),
    lastSeen: Math.max(now, ...saved.map((s) => s.lastSeen || 0)), // PC 시계를 뒤로 돌려도 늘지 않습니다.
    key: saved.find((s) => s.key)?.key || '',
  };
}
function save(state) {
  const text = Buffer.from(JSON.stringify(state)).toString('base64');
  try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, text); } catch { /* 레지스트리에는 남습니다 */ }
  reg(['add', REG, '/v', 'state', '/t', 'REG_SZ', '/d', text, '/f']);
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>ToonPro 정품 인증</title>
<style>body{font-family:'Malgun Gothic',sans-serif;background:#1b1f2a;color:#eee;padding:24px}textarea,input{width:100%;box-sizing:border-box;padding:8px;margin:6px 0}button{padding:9px 14px;margin-right:6px;cursor:pointer}#m{color:#f7c873}</style>
<h2>ToonPro 정품 인증</h2><p id="s"></p><label>이 PC의 고유번호 (제작자에게 보내 주세요)</label><input id="c" readonly><button id="copy">번호 복사</button>
<p>받은 정품키</p><textarea id="k" rows="4"></textarea><button id="ok">인증하기</button><button id="demo">체험 계속하기</button><p id="m"></p>
<script>const $=(i)=>document.getElementById(i);
lic.info().then((i)=>{$('c').value=i.code;$('s').textContent=i.days>0?'무료 체험 '+i.days+'일 남았습니다.':'무료 체험이 끝났습니다. 정품키가 필요합니다.';$('demo').hidden=i.days<=0});
$('copy').onclick=()=>{$('c').select();document.execCommand('copy');$('m').textContent='복사했습니다.'};
$('ok').onclick=()=>lic.activate($('k').value).then((ok)=>{if(!ok)$('m').textContent='정품키가 올바르지 않거나 이 PC의 키가 아닙니다.'});
$('demo').onclick=()=>lic.demo();</script>`;

// 통과하면 인증 창을 닫는 함수를, 창을 그냥 닫으면 null을 돌려줍니다.
async function gate() {
  const { BrowserWindow, ipcMain } = require('electron');
  const code = deviceCode(), state = load();
  save(state);
  const cloud = require('./cloud.cjs');
  const offlineKey = state.key.startsWith('TP1.');
  const net = cloud.enabled ? await cloud.status(code, offlineKey ? '' : state.key) : null;
  const blocked = net?.kind === 'blocked';
  if (net?.allowed || (!blocked && offlineKey && verify(state.key, code, state.lastSeen))) return () => {};
  // 관제실에 한 번도 연결하지 못한 PC만 로컬 체험을 씁니다.
  const days = net ? 0 : Math.max(0, Math.ceil((state.installedAt + DAYS * DAY - state.lastSeen) / DAY));
  const win = new BrowserWindow({ width: 520, height: 560, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'license-preload.cjs'), contextIsolation: true, sandbox: true } });
  return new Promise((done) => {
    const pass = () => done(() => win.destroy());
    ipcMain.handle('lic:info', () => ({ code, days }));
    ipcMain.handle('lic:activate', async (_e, input) => {
      const key = String(input).replace(/\s/g, '');
      const ok = key.startsWith('TP1.') ? !blocked && verify(key, code, state.lastSeen) : cloud.enabled && (await cloud.status(code, key))?.allowed;
      if (!ok) return false;
      save({ ...state, key });
      pass();
      return true;
    });
    ipcMain.handle('lic:demo', () => { if (days > 0) pass(); });
    win.on('closed', () => done(null));
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE));
  });
}
module.exports = { gate, verify, deviceCode };
