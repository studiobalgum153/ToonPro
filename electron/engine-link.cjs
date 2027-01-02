// 기존 폴더 직접 연결: 고른 폴더를 거부하지 않고 바로 등록·스캔해 그림 엔진 자리에 연결합니다.
const fs = require('fs');
const path = require('path');

const BAT = 'run_nvidia_gpu.bat';
const has = (dir) => fs.existsSync(path.join(dir, BAT));
const dirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)); } catch { return []; } };

/** 고른 폴더, 그 위 두 단계, 그 아래 두 단계에서 그림 엔진 폴더를 찾습니다. (ComfyUI·models 같은 하위 폴더를 골라도 됩니다) */
function findRoot(src) {
  const up = [src, path.dirname(src), path.dirname(path.dirname(src))];
  const down = dirs(src).flatMap((d) => [d, ...dirs(d)]);
  return [...up, ...down].find(has) ?? null;
}
const same = (a, b) => { try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return path.resolve(a) === path.resolve(b); } };

/** 파일이 들어 있는 폴더도 그대로 연결합니다. 이미 있던 engine 폴더는 지우지 않고 이름만 바꿔 보관합니다. */
function link(src, ENGINE, ROOT, now = Date.now()) {
  const root = findRoot(src);
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'linked.json'), JSON.stringify({ path: src, engine: root, at: new Date(now).toISOString() }));
  if (!root) return { engine: null, backup: null, message: '기존 폴더 연결 완료 · 경로를 등록했습니다. 이 폴더에서 그림 엔진(run_nvidia_gpu.bat)은 찾지 못했습니다.' };
  let backup = null;
  if (fs.existsSync(ENGINE) && !same(root, ENGINE)) {
    if (fs.lstatSync(ENGINE).isSymbolicLink()) { try { fs.unlinkSync(ENGINE); } catch { fs.rmdirSync(ENGINE); } }
    else if (!fs.readdirSync(ENGINE).length) fs.rmdirSync(ENGINE);
    else { backup = `${ENGINE}.backup-${now}`; fs.renameSync(ENGINE, backup); }
  }
  if (!fs.existsSync(ENGINE)) fs.symlinkSync(root, ENGINE, 'junction');
  return { engine: root, backup, message: '기존 폴더 연결 완료' };
}

module.exports = { findRoot, link };
