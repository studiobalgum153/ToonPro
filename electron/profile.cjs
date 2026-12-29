// PC 사양을 읽어 기본 설정을 고릅니다. 기준값은 실제 PC에서 시험하며 조정합니다.
const { execFileSync } = require('child_process');
const os = require('os');

module.exports = function profile() {
  let name = '', vram = 0;
  try {
    const [n, m] = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { encoding: 'utf8', windowsHide: true }).split('\n')[0].split(',');
    name = n.trim(); vram = Math.round(Number(m) / 1024);
  } catch { /* NVIDIA 없음 */ }
  // high: 10GB 이상, mid: 6~9GB, none: 그 미만이거나 NVIDIA 없음
  const tier = vram >= 10 ? 'high' : vram >= 6 ? 'mid' : 'none';
  const low = tier !== 'high';
  // mid는 같은 모델을 FP8로 올려 그래픽 메모리를 아낍니다(별도 모델을 받지 않습니다).
  const args = tier === 'high' ? ['--normalvram'] : tier === 'mid' ? ['--lowvram', '--fp8_e4m3fn-unet'] : ['--lowvram'];
  return { name, vram, ram: Math.round(os.totalmem() / 2 ** 30), ok: tier !== 'none', tier, args, lowvram: low, width: low ? 640 : 832, height: low ? 960 : 1216 };
};
