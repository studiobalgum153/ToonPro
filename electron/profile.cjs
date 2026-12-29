// PC 사양을 읽어 기본 설정을 고릅니다. 기준값은 실제 PC에서 시험하며 조정합니다.
const { execFileSync } = require('child_process');
const os = require('os');

module.exports = function profile() {
  let name = '', vram = 0;
  try {
    const [n, m] = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { encoding: 'utf8', windowsHide: true }).split('\n')[0].split(',');
    name = n.trim(); vram = Math.round(Number(m) / 1024);
  } catch { /* NVIDIA 없음 */ }
  const low = vram < 10;
  return { name, vram, ram: Math.round(os.totalmem() / 2 ** 30), ok: vram >= 6, lowvram: low, width: low ? 640 : 832, height: low ? 960 : 1216 };
};
