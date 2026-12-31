// 관제실 연결: 정품 확인, 암호화한 오프라인 토큰, 엔진 주소
const fs = require('fs');
const path = require('path');
const cfg = require('./toonpro.config.json');
// 연결 도우미는 암호화 열쇠가 달라 메인 프로그램의 토큰을 읽지 못하므로 따로 저장합니다.
const FILE = `C:\\ToonPro\\config\\${process.env.TOONPRO_ROLE === 'bridge' ? 'license-bridge' : 'license'}.dat`;
const enabled = Boolean(cfg.supabaseUrl && cfg.supabaseKey);

async function rpc(name, body) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', signal: AbortSignal.timeout(6000), body: JSON.stringify(body),
    headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error('관제실 응답 ' + res.status);
  return res.json();
}
let lastNotice = '';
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
    fs.writeFileSync(FILE, safeStorage.encryptString(JSON.stringify({ ...r, device, lastSeen: Date.now(), online: Date.now() })));
    lastNotice = r.notice || '';
    return r;
  } catch (e) {
    console.error('관제실 연결 실패:', e.message);
    if (!saved) return null;
    const now = Math.max(Date.now(), saved.lastSeen);
    const online = saved.online ?? saved.lastSeen; // 마지막 서버 확인 시각
    lastNotice = saved.notice || ''; // 시계를 뒤로 돌려도 늘지 않습니다.
    fs.writeFileSync(FILE, safeStorage.encryptString(JSON.stringify({ ...saved, online, lastSeen: now })));
    return { ...saved, allowed: saved.allowed && (saved.until === null || saved.until > now) && now - online < (saved.offline_days ?? 14) * 86400000 };
  }
}
const manifest = async () => (enabled ? rpc('get_manifest', {}).catch(() => ({})) : {});
module.exports = { enabled, status, manifest, notice: () => lastNotice };
