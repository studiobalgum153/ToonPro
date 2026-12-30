// 온라인이면 러버블 도메인, 끊기면 앱에 담긴 화면을 '같은 주소'로 보여 줍니다(작업 저장소가 유지됩니다).
const { app, net, protocol } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
let site = '';
try { site = JSON.parse(fs.readFileSync(path.join(__dirname, 'toonpro.config.json'), 'utf8')).url; } catch { /* 설정 없음 */ }
const remote = /^https:\/\/[a-z0-9.-]+/i.test(site);
const ORIGIN = remote ? new URL(site).origin : 'https://toonpro.local';
let online = remote;

function local(url) {
  const root = path.join(RES, 'dist-offline');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'offline.html');
  return net.fetch(pathToFileURL(file).toString());
}
function serve() {
  protocol.handle('https', async (request) => {
    const url = new URL(request.url);
    const pass = () => net.fetch(request, { bypassCustomProtocolHandlers: true });
    if (url.origin !== ORIGIN) return pass();
    const page = request.headers.get('accept')?.includes('text/html');
    if (page && remote) online = true;
    if (!online) return local(url);
    try {
      const res = await net.fetch(request, { bypassCustomProtocolHandlers: true, ...(page && { signal: AbortSignal.timeout(6000) }) });
      if (page && !res.ok) throw new Error('page');
      return res;
    } catch {
      if (page) online = false;
      return local(url);
    }
  });
}
module.exports = { ORIGIN, RES, serve };
