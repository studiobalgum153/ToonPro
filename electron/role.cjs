// 실행 파일 이름으로 역할(main / bridge)을 정합니다.
// 예전 설치 파일은 ToonPro와 ToonPro Bridge가 같은 폴더에 설치되어 서로의 프로그램 파일을 덮어썼습니다.
// 어느 쪽 파일이 남아 있어도 ToonPro.exe는 메인 창을, ToonPro Bridge.exe는 연결 도우미를 실행하게 합니다.
const path = require('path');

module.exports = function role(execPath, packaged, fallback) {
  if (!packaged) return fallback; // 개발 실행(electron.exe)은 실행한 파일 그대로
  return /bridge/i.test(path.basename(String(execPath))) ? 'bridge' : 'main';
};
