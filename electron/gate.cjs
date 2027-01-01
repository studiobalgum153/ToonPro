// 관제실 상태를 IPC·브릿지 호출에 강제한다. engine.cjs 맨 앞에서 불러야 한다.
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path');
const cfg = require('./toonpro.config.json');
const json = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), n), 'utf8')); } catch { return d; } };
let cache, at = 0;
async function rpc(name, body) {
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(6000), body: JSON.stringify(body), headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`관제실 응답 ${r.status}`);
  return r.json();
}
async function states() {
  if (!cache || Date.now() - at > 15000) {
    try { cache = await rpc('engine_states', {}); fs.writeFileSync(path.join(app.getPath('userData'), 'gate.json'), JSON.stringify(cache)); }
    catch { cache = json('gate.json', {}); } // 오프라인: 마지막 상태 유지
    at = Date.now();
  }
  const codes = json('engines.json', {}).codes || {}, out = { ...cache };
  for (const id in out) if (out[id] === 'locked' && codes[id] && await rpc('redeem_code', { p_engine: id, p_code: codes[id] }).catch(() => false)) out[id] = 'open';
  return out;
}
const GUARD = { 'tp:generate': () => 'image', 'tp:enable': (a) => (a[1] ? a[0] : null), 'tp:loraBegin': () => 'lora', 'tp:loraStart': () => 'lora', 'tp:batch': () => 'image', 'tp:sound': () => 'audio' };
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) => handle(name, !GUARD[name] ? fn : async (e, ...a) => {
  const id = GUARD[name](a), s = id && (await states())[id];
  if (s && s !== 'open') throw new Error('관제실에서 사용이 제한된 엔진입니다.');
  return fn(e, ...a);
});
ipcMain.handle('tp:gateStates', states);
