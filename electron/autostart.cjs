// 윈도우 시작 시 자동 실행: 처음 실행할 때 한 번만 켜고, 그 뒤에는 사용자가 트레이 메뉴에서 고른 값을 따릅니다.
const nodeFs = require('fs');
const nodePath = require('path');

module.exports = function autostart(app, fs = nodeFs) {
  const flag = nodePath.join(app.getPath('userData'), 'autostart.json');
  const enabled = () => app.getLoginItemSettings().openAtLogin === true;
  const set = (on) => {
    app.setLoginItemSettings({ openAtLogin: on === true });
    try { fs.writeFileSync(flag, JSON.stringify({ openAtLogin: on === true })); } catch { /* 기록 실패는 무시 */ }
    return enabled();
  };
  // 설치된 프로그램에서만 등록합니다(개발 실행은 electron.exe가 등록되므로 제외).
  const init = () => (app.isPackaged && !fs.existsSync(flag) ? set(true) : enabled());
  return { init, set, enabled };
};
