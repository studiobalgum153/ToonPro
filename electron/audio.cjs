// 음성·영상 엔진 추가 장착. 이미 있는 것은 건너뛰며 그림·글 엔진은 건드리지 않습니다.
const { app, dialog, BrowserWindow } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = 'C:\\ToonPro';
const GH = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
// [관제실 항목, 이름, 기본 주소, 설치 폴더, 설치 확인 파일]
const PACKS = [
  ['sherpa-onnx', '음성인식 실행기', `${GH}/v2.0.3/sherpa-onnx-v2.0.3-win-x64-shared-MT-Release.tar.bz2`, 'engines\\sherpa-onnx', 'bin\\sherpa-onnx.exe'],
  ['sherpa-ko', '한국어 음성인식 모델', `${GH}/asr-models/sherpa-onnx-streaming-zipformer-korean-2024-06-16.tar.bz2`, 'models\\sherpa-ko', 'tokens.txt'],
  ['ffmpeg', 'FFmpeg', 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip', 'engines\\ffmpeg', 'bin\\ffmpeg.exe'],
];
const extract = (file, dir) => new Promise((ok, no) => execFile(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', file, '-C', dir], { windowsHide: true }, (e) => (e ? no(new Error('압축 해제 실패')) : ok())));

async function install(missing) {
  const { download } = require('./installer.cjs');
  const remote = (await require('./cloud.cjs').manifest()) || {};
  const win = () => BrowserWindow.getAllWindows()[0];
  for (const [id, name, fallback, dir] of missing) {
    const url = remote[id]?.url?.startsWith('https://') ? remote[id].url : fallback;
    const target = path.join(ROOT, dir), temp = target + '.tmp';
    const pack = path.join(ROOT, id + (url.endsWith('.zip') ? '.zip' : '.tar.bz2'));
    await download(url, pack, (p) => { win()?.setProgressBar(p / 100); win()?.setTitle(`ToonPro · ${name} 받는 중 ${Math.round(p)}%`); });
    fs.rmSync(temp, { recursive: true, force: true });
    fs.mkdirSync(temp, { recursive: true });
    await extract(pack, temp);
    // 압축 안의 최상위 폴더 하나를 설치 폴더로 옮깁니다.
    const items = fs.readdirSync(temp);
    fs.rmSync(target, { recursive: true, force: true }); // 덜 설치된 폴더만 여기에 옵니다.
    fs.renameSync(items.length === 1 ? path.join(temp, items[0]) : temp, target);
    fs.rmSync(temp, { recursive: true, force: true });
    fs.unlinkSync(pack);
  }
  win()?.setProgressBar(-1);
  win()?.setTitle('ToonPro');
}

app.whenReady().then(() => setTimeout(async () => {
  if (!BrowserWindow.getAllWindows().length) return;
  // 관제실에서 끈 항목과 이미 설치된 항목은 건너뜁니다.
  const remote = (await require('./cloud.cjs').manifest()) || {};
  const missing = PACKS.filter(([id, , , dir, check]) => remote[id]?.enabled !== false && !fs.existsSync(path.join(ROOT, dir, check)));
  if (!missing.length) return;
  const { response } = await dialog.showMessageBox({ message: '음성·영상 엔진을 추가로 설치할까요?', detail: missing.map((p) => p[1]).join(', '), buttons: ['설치', '나중에'], cancelId: 1 });
  if (response !== 0) return;
  try {
    await install(missing);
    dialog.showMessageBox({ message: '음성·영상 엔진 설치를 마쳤습니다.' });
  } catch (e) { dialog.showErrorBox('설치하지 못했습니다', e.message + '\n다음 실행 때 다시 시도할 수 있습니다.'); }
}, 8000));
