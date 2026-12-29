// 내 PC의 ComfyUI 연결 도우미: 설정 안내 → 연결 확인 → 시험 그림.
import { useState } from 'react';
import { toast } from 'sonner';

const KEY = 'toonpro.comfy';
const DEFAULT_URL = 'http://127.0.0.1:8188';
// 11434는 글 AI(Ollama) 주소라, 잘못 저장돼 있으면 그림 엔진 주소로 되돌립니다.
const read = () => { try { const v = localStorage.getItem(KEY); return v && !v.includes(':11434') ? v : DEFAULT_URL; } catch { return DEFAULT_URL; } };

async function testDraw(url: string, ckpt: string): Promise<string> {
  const node = (class_type: string, inputs: object) => ({ class_type, inputs });
  const prompt = {
    1: node('CheckpointLoaderSimple', { ckpt_name: ckpt }),
    2: node('CLIPTextEncode', { clip: ['1', 1], text: 'rough pencil storyboard sketch, webtoon, a young man looking over a city from a rooftop, monochrome, loose lines' }),
    3: node('CLIPTextEncode', { clip: ['1', 1], text: 'color, photo, text, watermark' }),
    4: node('EmptyLatentImage', { width: 832, height: 1216, batch_size: 1 }),
    5: node('KSampler', { model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0], seed: Math.floor(Math.random() * 1e9), steps: 20, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1 }),
    6: node('VAEDecode', { samples: ['5', 0], vae: ['1', 2] }),
    7: node('SaveImage', { images: ['6', 0], filename_prefix: 'toonpro_test' }),
  };
  const res = await fetch(`${url}/prompt`, { method: 'POST', body: JSON.stringify({ prompt }) });
  if (!res.ok) throw new Error(`ComfyUI가 요청을 거절했습니다 (${res.status})`);
  const { prompt_id } = await res.json();
  for (let i = 0; i < 300; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const job = (await (await fetch(`${url}/history/${prompt_id}`)).json())[prompt_id];
    if (!job) continue;
    const img = job.outputs?.['7']?.images?.[0];
    if (!img) throw new Error('그리기에 실패했습니다. ComfyUI 검은 창의 오류를 확인하세요.');
    return URL.createObjectURL(await (await fetch(`${url}/view?${new URLSearchParams(img)}`)).blob());
  }
  throw new Error('10분 안에 끝나지 않았습니다.');
}

export function ComfyHelper() {
  const [url, setUrl] = useState(read);
  const [models, setModels] = useState<string[]>([]);
  const [ckpt, setCkpt] = useState('');
  const [state, setState] = useState<'idle' | 'ok' | 'fail' | 'draw'>('idle');
  const [image, setImage] = useState('');
  const base = url.trim().replace(/\/+$/, '');
  const flag = `--enable-cors-header ${location.origin}`;
  const check = async () => {
    try {
      const info = await (await fetch(`${base}/object_info/CheckpointLoaderSimple`)).json();
      const list: string[] = info.CheckpointLoaderSimple.input.required.ckpt_name[0];
      setModels(list); setCkpt(list.find((m) => /xl/i.test(m)) ?? list[0] ?? ''); setState('ok');
      try { localStorage.setItem(KEY, base); } catch { /* 저장 못 해도 사용 가능 */ }
    } catch { setState('fail'); }
  };
  const draw = async () => {
    setState('draw');
    try { setImage(await testDraw(base, ckpt)); } catch (e) { toast.error(e instanceof Error ? e.message : '시험 그림 실패'); }
    setState('ok');
  };
  const btn = 'w-full rounded-md border py-1';
  if (typeof window !== 'undefined' && window.tp) return null;
  return <details className="rounded-md border p-2">
    <summary className="cursor-pointer font-bold">🔌 내 PC 그림 AI 연결 도우미</summary>
    <ol className="mt-2 list-decimal space-y-2 pl-4">
      <li>ComfyUI 폴더의 <b>run_nvidia_gpu.bat</b>를 메모장으로 열고, main.py가 있는 줄 끝에 한 칸 띄고 붙여넣은 뒤 저장하세요.
        <code className="my-1 block break-all rounded bg-desk p-1">{flag}</code>
        <button type="button" className={btn} onClick={() => navigator.clipboard.writeText(flag).then(() => toast.success('복사했습니다.'), () => toast.error('직접 선택해 복사해 주세요.'))}>문구 복사</button></li>
      <li>ComfyUI를 끄고 그 파일로 다시 실행하세요.</li>
      <li><input className="w-full rounded-md border bg-card p-1" aria-label="ComfyUI 주소" value={url} onChange={(e) => { setUrl(e.target.value); setState('idle'); }} />
        <button type="button" className={btn} onClick={check}>연결 확인</button>
        {state === 'fail' && <div role="alert">❌ 연결 실패: ComfyUI가 켜져 있는지, 1번 문구와 주소가 맞는지 확인하세요. 브라우저가 내 기기 접근을 물으면 ‘허용’을 눌러 주세요.</div>}
        {models.length > 0 && state !== 'fail' && <div>✅ 연결됨</div>}</li>
      {models.length > 0 && <li><select aria-label="그림 모델" className="w-full rounded-md border bg-card p-1" value={ckpt} onChange={(e) => setCkpt(e.target.value)}>{models.map((m) => <option key={m}>{m}</option>)}</select>
        <button type="button" className={btn} disabled={state === 'draw'} onClick={draw}>{state === 'draw' ? '그리는 중…' : '시험 그림 그리기'}</button>
        {image && <img src={image} alt="시험 그림" className="mt-1 w-full" />}</li>}
    </ol>
  </details>;
}
