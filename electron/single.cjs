// 한 번에 하나만 실행: 이미 켜져 있으면 그 창을 앞으로 가져오게 알리고 false를 돌려줍니다.
// 저장 폴더(userData) 잠금 대신 이름 붙은 통로를 써서, 다른 ToonPro 프로그램(연결 도우미)과 부딪히지 않습니다.
const net = require('net');
const os = require('os');
const path = require('path');

const address = (name) => {
  let user = 'user';
  try { user = os.userInfo().username.replace(/[^0-9A-Za-z가-힣_-]/g, '_'); } catch { /* 이름을 못 읽어도 진행 */ }
  return process.platform === 'win32' ? `\\\\.\\pipe\\${name}-${user}` : path.join(os.tmpdir(), `${name}-${user}.sock`);
};

module.exports = function single(name, onSecond, at = address(name)) {
  return new Promise((done) => {
    const server = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.end();
      try { onSecond(); } catch { /* 창이 아직 없으면 무시 */ }
    });
    server.once('error', (e) => {
      // 잠금을 만들지 못한 것만으로는 실행을 막지 않습니다(창이 안 뜨는 것보다 낫습니다).
      if (e.code !== 'EADDRINUSE') return done(true);
      const probe = net.connect(at);
      const timer = setTimeout(() => { probe.destroy(); done(true); }, 2000);
      probe.once('connect', () => { clearTimeout(timer); probe.end(); done(false); });
      probe.once('error', () => { clearTimeout(timer); done(true); }); // 주인 없는 흔적이면 그대로 실행
    });
    server.listen(at, () => { server.unref(); done(true); });
  });
};
module.exports.address = address;
