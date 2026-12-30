// 관제실 연결: 정품 확인, 암호화한 오프라인 토큰, 엔진 주소
const fs = require('fs');
const path = require('path');
const cfg = require('./toonpro.config.json');
const FILE = 'C:\\ToonPro\\config\\license.dat';
const enabled = Boolean(cfg.supabaseUrl && cfg.supabaseKey);

async function rpc(name, body) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', signal: AbortSignal.timeout(6000), body: JSON.stringify(body),
    headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error('관제실 응답 ' + res.status);
  return res.json();
}
// 서버 답을 돌려줍니다. 연결이 안 되면 저장된 토큰, 토큰도 없으면 null.
async function status(device, key) {
  const { safeStorage } = require('electron');
  let saved = null;
  try { saved = JSON.parse(safeStorage.decryptString(fs.readFileSync(FILE))); } catch { /* 토큰 없음 */ }
  if (saved?.device !== device) saved = null;
  try {
    const r = await rpc('checkin', { p_device: device, p_key: key || null });
    if (r.error) return { allowed: false, error: r.error };
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, safeStorage.encryptString(JSON.stringify({ ...r, device, lastSeen: Date.now() })));
    return r;
  } catch (e) {
    console.error('관제실 연결 실패:', e.message);
    if (!saved) return null;
    const now = Math.max(Date.now(), saved.lastSeen); // 시계를 뒤로 돌려도 늘지 않습니다.
    fs.writeFileSync(FILE, safeStorage.encryptString(JSON.stringify({ ...saved, lastSeen: now })));
    return { ...saved, allowed: saved.allowed && (saved.until === null || saved.until > now) };
  }
}
const manifest = async () => (enabled ? rpc('get_manifest', {}).catch(() => ({})) : {});
module.exports = { enabled, status, manifest };
