// 30초마다 이 PC의 엔진 상태를 관제실에 보고하고, 허용 엔진 목록을 받아 옵니다.
const fs = require('fs'), path = require('path');
const { app } = require('electron');
const cfg = require('./toonpro.config.json');
const file = () => path.join(app.getPath('userData'), 'permit.json');
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
const up = (url) => fetch(url, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
const started = Date.now();

async function probe() {
  const [text, image, a, b] = await Promise.all([up('http://127.0.0.1:11434/api/version'), up('http://127.0.0.1:8188/system_stats'), up('http://127.0.0.1:9880'), up('http://127.0.0.1:7851')]);
  const installed = readJson(path.join(app.getPath('userData'), 'engines.json'), {}).installed || {};
  // 켠 지 90초 안에 응답이 없으면 '준비 중'으로 봅니다.
  const s = (ok) => (ok ? 'ready' : Date.now() - started < 90000 ? 'loading' : 'error');
  return { online: 'ready', text: s(text), image: s(image), lora: s(image && installed.lora), audio: s(a || b), motion: s(image && installed.motion) };
}
async function beat() {
  try {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/report_status`, {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device: require('./license.cjs').deviceCode(), p_status: await probe() }),
    });
    if (res.ok) fs.writeFileSync(file(), JSON.stringify(await res.json()));
  } catch { /* 오프라인: 마지막 허용 목록 유지 */ }
}
let timer = null;
module.exports = {
  start() { if (timer || !cfg.supabaseUrl) return; beat(); timer = setInterval(beat, 30000); },
  refresh: beat,
  /** null: 관제실 미설정, true: 허용, false: 미신청 */
  permit(id) { const list = readJson(file(), {}).engines; return Array.isArray(list) ? list.includes(id === 'tts' ? 'audio' : id) : null; },
};
