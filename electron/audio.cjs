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

// 사운드 엔진(TTS): 윈도우에 들어 있는 한국어 목소리를 내 PC 안(127.0.0.1)에서만 빌려줍니다.
// 신호등이 확인하는 포트(9880, 사용 중이면 7851)를 엽니다. http://127.0.0.1:9880 에서 소리를 시험할 수 있습니다.
const http = require('http');
const os = require('os');
const PORTS = [9880, 7851];
const SPEAK = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'ko-KR' } | Select-Object -First 1
if (-not $v) { exit 2 }
$s.SelectVoice($v.VoiceInfo.Name)
if ($env:TP_WAV) {
  [Console]::InputEncoding = [System.Text.Encoding]::UTF8
  $s.SetOutputToWaveFile($env:TP_WAV)
  $s.Speak([Console]::In.ReadToEnd())
}
$s.Dispose()
`;
// 글은 명령줄이 아니라 표준 입력으로 넘겨, 글 내용이 명령으로 실행되지 않게 합니다.
const powershell = (text, wav) => new Promise((ok, no) => {
  const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SPEAK, 'utf16le').toString('base64')],
    { windowsHide: true, timeout: 60000, env: { ...process.env, TP_WAV: wav || '' } }, (e) => (e ? no(e) : ok()));
  child.stdin.on('error', () => {});
  child.stdin.end(text || '', 'utf8');
});
const PAGE = `<!doctype html><meta charset="utf-8"><title>ToonPro 사운드 엔진</title>
<h3>ToonPro 사운드 엔진 작동 중</h3><textarea id="t" rows="4" cols="40">안녕하세요. 툰프로 목소리 시험입니다.</textarea><br>
<button id="b">읽어 주기</button> <span id="m"></span>
<script>b.onclick=async()=>{m.textContent='만드는 중...';const r=await fetch('/tts',{method:'POST',body:t.value});
if(!r.ok){m.textContent='실패했습니다';return}m.textContent='';new Audio(URL.createObjectURL(await r.blob())).play()}</script>`;

let seq = 0;
function handle(port) {
  return (req, res) => {
    const self = [`127.0.0.1:${port}`, `localhost:${port}`];
    const origin = req.headers.origin;
    const app_ = require('./web.cjs').ORIGIN;
    const own = self.some((h) => origin === `http://${h}`);
    // 다른 웹사이트가 이 PC의 목소리를 쓰지 못하게 막습니다.
    if (!self.includes(req.headers.host) || (origin && origin !== app_ && !own)) { res.writeHead(403); return res.end(); }
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(PAGE); }
    if (req.method !== 'POST' || req.url !== '/tts') { res.writeHead(404); return res.end(); }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 20000) req.destroy(); else chunks.push(c); });
    req.on('end', async () => {
      const wav = path.join(os.tmpdir(), `toonpro-tts-${process.pid}-${++seq}.wav`);
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (!text) { res.writeHead(400); return res.end(); }
        await powershell(text, wav);
        const data = fs.readFileSync(wav);
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': data.length });
        res.end(data);
      } catch (e) {
        console.error('목소리 만들기 실패:', e.message);
        res.writeHead(500); res.end();
      } finally { fs.rmSync(wav, { force: true }); }
    });
  };
}
function listen(i = 0) {
  if (i >= PORTS.length) return console.error('사운드 엔진 포트를 열지 못했습니다.');
  const server = http.createServer(handle(PORTS[i]));
  server.once('error', () => listen(i + 1));
  server.listen(PORTS[i], '127.0.0.1');
}
app.whenReady().then(async () => {
  if (process.platform !== 'win32') return;
  // 한국어 목소리가 실제로 있을 때만 서버를 열어, 녹색불이 거짓이 되지 않게 합니다.
  try { await powershell(); listen(); } catch { console.error('윈도우 한국어 음성이 없어 사운드 엔진을 켜지 않았습니다.'); }
});
