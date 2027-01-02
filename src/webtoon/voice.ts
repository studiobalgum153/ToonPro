// 음성 입력(내 PC의 Whisper)과 읽어주기(Supertonic 2, 실패하면 윈도우 음성). 모델은 처음 한 번만 내려받습니다.
type Asr = (audio: Float32Array, opt: Record<string, unknown>) => Promise<{ text: string }>;
type Tts = (text: string, opt: Record<string, unknown>) => Promise<{ audio: Float32Array; sampling_rate: number }>;
type Note = (t: string) => void;
const TTS_ID = 'onnx-community/Supertonic-TTS-2-ONNX';

const progress = (label: string, onNote: Note) => (p: { status: string; progress?: number; file?: string }) => {
  if (p.status === 'progress' && p.file?.includes('.onnx')) onNote(`${label} 준비 ${Math.round(p.progress ?? 0)}%`);
};

let asr: Promise<Asr> | null = null;
function loadAsr(onNote: Note) {
  asr ??= import('@huggingface/transformers').then(async ({ pipeline }) => (await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
    device: 'wasm', dtype: 'q8', // 그림 엔진이 쓰는 GPU는 건드리지 않습니다.
    progress_callback: progress('음성 인식 모델', onNote),
  })) as unknown as Asr).catch((e) => { asr = null; throw new Error(`음성 모델을 불러오지 못했습니다. 처음 한 번은 인터넷이 필요합니다. (${(e as Error).message})`); });
  return asr;
}

let tts: Promise<Tts> | null = null;
function loadTts(onNote: Note) {
  tts ??= import('@huggingface/transformers').then(async ({ pipeline }) => (await pipeline('text-to-speech', TTS_ID, {
    device: 'wasm', dtype: 'fp32', progress_callback: progress('투니 목소리', onNote),
  })) as unknown as Tts).catch((e) => { tts = null; throw e; });
  return tts;
}

// 목소리 파일도 저장해 두어야 인터넷 없이 읽을 수 있습니다.
async function voiceData(id: string) {
  const url = `https://huggingface.co/${TTS_ID}/resolve/main/voices/${id}.bin`;
  const store = await caches.open('tooni-voices');
  let res = await store.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`목소리 파일 오류 ${res.status}`);
    await store.put(url, res.clone());
  }
  return new Float32Array(await res.arrayBuffer());
}

export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5'];
const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장 생략 */ } };
export const getVoice = () => get('tp.tooni.voiceId', 'F2');
export const setVoice = (v: string) => set('tp.tooni.voiceId', v);
export const getTone = () => Number(get('tp.tooni.tone', '1.2')) || 1.2; // 1=원래, 클수록 어린 느낌
export const setTone = (v: number) => set('tp.tooni.tone', String(v));

// 녹음을 시작하고 { stop, cancel }을 돌려줍니다. stop은 받아쓴 글을 돌려줍니다.
export async function record(onNote: Note) {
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

let turn = 0; // 새로 말하거나 멈추면 이전 읽기를 버립니다.
let player: AudioContext | null = null;

export function hush() {
  turn++;
  void player?.close(); player = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

function windowsVoice(text: string) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR'; u.rate = 1.25; u.pitch = 1.5;
  const ko = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('ko'));
  u.voice = ko.find((v) => v.localService) ?? ko[0] ?? null;
  speechSynthesis.speak(u);
}

export async function speak(raw: string, onNote: Note = () => {}) {
  hush();
  const mine = turn;
  const text = raw.replace(/(글|그림)규칙.*$/gm, '').replace(/[*#`☰>→·<]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return;
  try {
    onNote('목소리 만드는 중...');
    const engine = await loadTts(onNote), voice = await voiceData(getVoice()), tone = getTone();
    const ctx = new AudioContext();
    if (mine !== turn) return void ctx.close();
    player = ctx;
    let at = 0;
    // 문장 단위로 만들어 첫 문장부터 바로 들려줍니다.
    for (const line of text.match(/[^.!?]+[.!?]*/g) ?? [text]) {
      if (!line.trim()) continue;
      const out = await engine(`<ko>${line.trim()}</ko>`, { speaker_embeddings: voice, num_inference_steps: 5, speed: 1.15 / tone });
      if (mine !== turn) return;
      const buf = ctx.createBuffer(1, out.audio.length, out.sampling_rate);
      buf.getChannelData(0).set(out.audio);
      const src = Object.assign(ctx.createBufferSource(), { buffer: buf });
      src.playbackRate.value = tone; // 음높이를 올려 어린 느낌을 냅니다.
      src.connect(ctx.destination);
      at = Math.max(at, ctx.currentTime);
      src.start(at);
      at += buf.duration / tone;
    }
    onNote('');
  } catch (e) {
    if (mine !== turn) return;
    onNote(`투니 목소리를 못 불러와 윈도우 음성으로 읽습니다. (${(e as Error).message})`);
    windowsVoice(text);
  }
}
