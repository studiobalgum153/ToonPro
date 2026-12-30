// 내 PC 그림 엔진에 자동으로 연결하고 상태를 한 줄로 보여 줍니다.
import { useEffect, useState } from 'react';

const KEY = 'toonpro.comfy';
const DEFAULT_URL = 'http://127.0.0.1:8188';
export const comfyUrl = () => { try { const v = localStorage.getItem(KEY); return v && !v.includes(':11434') ? v : DEFAULT_URL; } catch { return DEFAULT_URL; } };

export function ComfyHelper() {
  const [url, setUrl] = useState(comfyUrl);
  const [model, setModel] = useState<string | null>(null);
  useEffect(() => {
    const check = () => fetch(`${url}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(5000) })
      .then((r) => r.json())
      .then((d) => setModel(d.CheckpointLoaderSimple.input.required.ckpt_name[0][0] ?? ''), () => setModel(null));
    void check();
    const t = setInterval(check, 10000);
    return () => clearInterval(t);
  }, [url]);
  return <div className="rounded-xl border bg-card p-3 text-xs">
    <p>{model === null ? '🔴 내 PC 엔진에 연결되지 않았습니다. ComfyUI를 켜 주세요.' : model ? `🟢 내 PC 엔진 자동 연결됨 (${model.replace(/\.safetensors$/, '')})` : '🟡 연결됐지만 그림 모델이 없습니다.'}</p>
    <details className="mt-2"><summary className="cursor-pointer opacity-70">고급 설정</summary>
      <input aria-label="엔진 주소" className="mt-2 w-full rounded-md border bg-background p-1" defaultValue={url} onBlur={(e) => { const v = e.target.value.trim().replace(/\/$/, '') || DEFAULT_URL; try { localStorage.setItem(KEY, v); } catch { /* 저장 불가 */ } setUrl(v); }} />
    </details>
  </div>;
}
