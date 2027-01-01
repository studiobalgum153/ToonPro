// 30초마다, 그리고 설치·실행 직후 각 엔진의 실제 상태를 관제실에 보냅니다.
const { app } = require('electron');
const fs = require('fs'), path = require('path');
const cfg = require('./toonpro.config.json');
const errors = {}, seen = {};
const alive = (url) => fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'engines.json'), 'utf8')); } catch { return {}; } };
async function beat() {
  try {
    const live = { image: await alive('http://127.0.0.1:8188/system_stats'), text: await alive('http://127.0.0.1:11434/api/tags'), tts: await alive('http://127.0.0.1:9880/') };
    const installed = saved().installed || {}, out = {};
    for (const id of ['ai', 'text', 'image', 'lora', 'tts', 'motion']) {
      // lora·motion은 설치 기록이 있고 그림 엔진이 응답해야 정상입니다.
      const on = id === 'lora' || id === 'motion' ? !!installed[id] && live.image : !!live[id];
      if (on) seen[id] = true;
      const message = errors[id] || (!on && seen[id] ? '연결 끊김' : '');
      out[id] = { status: message ? 'error' : on ? 'active' : 'granted', error_message: message };
    }
    await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/heartbeat`, { method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device: require('./license.cjs').deviceCode(), p_status: out }) });
  } catch { /* 오프라인: 다음 주기에 다시 보냅니다. */ }
}
/** 설치·실행 결과를 기록하고 바로 보냅니다. error가 없으면 성공입니다. */
function note(id, error) {
  const key = id === 'audio' ? 'tts' : id;
  errors[key] = error ? (/ENOSPC|no space/i.test(error) ? '디스크 공간 부족' : String(error).slice(0, 200)) : '';
  void beat();
}
app.whenReady().then(() => { void beat(); setInterval(beat, 30000); });
module.exports = { note };
