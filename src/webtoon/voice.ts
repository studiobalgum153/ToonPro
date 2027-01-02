// 음성 입력(내 PC의 Whisper)과 읽어주기(윈도우 음성). 모델은 처음 한 번만 내려받습니다.
type Asr = (audio: Float32Array, opt: Record<string, unknown>) => Promise<{ text: string }>;
let asr: Promise<Asr> | null = null;

function loadAsr(onNote: (t: string) => void) {
  asr ??= import('@huggingface/transformers').then(async ({ pipeline }) => (await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
    device: 'wasm', dtype: 'q8', // 그림 엔진이 쓰는 GPU는 건드리지 않습니다.
    progress_callback: (p: { status: string; progress?: number; file?: string }) => { if (p.status === 'progress' && p.file?.endsWith('.onnx')) onNote(`음성 모델 준비 ${Math.round(p.progress ?? 0)}%`); },
  })) as unknown as Asr).catch((e) => { asr = null; throw new Error(`음성 모델을 불러오지 못했습니다. 처음 한 번은 인터넷이 필요합니다. (${(e as Error).message})`); });
  return asr;
}

// 녹음을 시작하고 { stop, cancel }을 돌려줍니다. stop은 받아쓴 글을 돌려줍니다.
export async function record(onNote: (t: string) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error('마이크를 쓸 수 없습니다. 연결과 윈도우 마이크 권한을 확인해 주세요.'); });
  const rec = new MediaRecorder(stream), chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  const end = () => new Promise<void>((ok) => { if (rec.state === 'inactive') return ok(); rec.onstop = () => ok(); rec.stop(); stream.getTracks().forEach((t) => t.stop()); });
  return {
    cancel: () => void end(),
    stop: async () => {
      await end();
      onNote('받아쓰는 중...');
      const ctx = new AudioContext({ sampleRate: 16000 });
      try {
        const audio = (await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())).getChannelData(0);
        if (!audio.some((v) => Math.abs(v) > 0.02)) return ''; // 무음은 엉뚱한 글이 나와서 버립니다.
        return (await (await loadAsr(onNote))(audio, { language: 'korean', task: 'transcribe', chunk_length_s: 30 })).text.trim();
      } finally { void ctx.close(); }
    },
  };
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/(글|그림)규칙.*$/gm, '').replace(/[*#`☰>→·]/g, ' '));
  u.lang = 'ko-KR';
  const ko = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('ko'));
  u.voice = ko.find((v) => v.localService) ?? ko[0] ?? null; // 오프라인 음성 우선
  speechSynthesis.speak(u);
}
export const hush = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };
