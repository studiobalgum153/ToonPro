export interface Task { title: string; step: string; pct: number | null; start: number; error?: string; retry: () => void; cancel: () => void }
let task: Task | null = null, ctl: AbortController | null = null, beat = 0, limit = 0;
const subs = new Set<() => void>();
const set = (t: Task | null) => { task = t; subs.forEach((f) => f()); };
export const getTask = () => task;
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const taskSignal = () => ctl?.signal;
/** flowing: 엔진이 진행 신호를 보내기 시작하면 30초, 그 전(모델 올리는 중)은 180초까지 기다립니다. */
export function report(step: string, pct: number | null = null, flowing = false) {
  beat = Date.now(); limit = flowing ? 30000 : 180000;
  if (task && !task.error) set({ ...task, step, pct });
}
const friendly = (m: string) =>
  /out of memory|allocat/i.test(m) ? `그래픽 메모리가 부족합니다. (${m})`
  : /not in list|ckpt|checkpoint|모델/i.test(m) ? `모델 파일이 없거나 읽지 못했습니다. (${m})`
  : /failed to fetch|fetch failed|networkerror/i.test(m) ? '엔진에 연결할 수 없습니다. 켜져 있는지 확인해 주세요.' : m;

export async function runTask<T>(title: string, job: () => Promise<T>): Promise<T> {
  if (ctl) throw new Error('다른 작업이 진행 중입니다.');
  const mine = (ctl = new AbortController());
  const retry = () => { void runTask(title, job).catch(() => {}); };
  set({ title, step: '준비 중...', pct: null, start: Date.now(), retry, cancel: () => mine.abort('cancel') });
  beat = Date.now(); limit = 180000;
  const watch = setInterval(() => { if (Date.now() - beat > limit) mine.abort(`${limit / 1000}초 동안 엔진의 응답이 없습니다.`); }, 1000);
  try {
    const stopped = new Promise<never>((_, no) => mine.signal.addEventListener('abort', () => no(new Error(String(mine.signal.reason)))));
    const out = await Promise.race([job(), stopped]);
    set(null);
    return out;
  } catch (e) {
    if (mine.signal.reason === 'cancel') set(null);
    else {
      const m = mine.signal.aborted ? String(mine.signal.reason) : e instanceof Error ? e.message : String(e);
      mine.abort(m);
      set({ ...task!, error: friendly(m) });
    }
    throw e;
  } finally { clearInterval(watch); ctl = null; }
}
export const dismiss = () => set(null);

/** ComfyUI의 진행 메시지를 받습니다. 반환값을 호출하면 연결을 닫습니다. */
export function watchComfy(url: string, clientId: string, label: string, done: number, total: number) {
  const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?clientId=${clientId}`);
  const signal = taskSignal();
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return;
    const { type, data } = JSON.parse(e.data);
    if (type === 'progress') report(`${label} (${done + 1}/${total}컷)`, Math.round(((done + data.value / data.max) / total) * 100), data.value < data.max);
    else if (type === 'executing') report(`${label} 처리 중 (${done + 1}/${total}컷)`, Math.round((done / total) * 100));
  };
  const stop = () => {
    if (signal?.aborted) {
      void fetch(`${url}/queue`, { method: 'POST', body: JSON.stringify({ clear: true }) }).catch(() => {});
      void fetch(`${url}/interrupt`, { method: 'POST' }).catch(() => {});
    }
    ws.close();
  };
  signal?.addEventListener('abort', stop, { once: true });
  return () => ws.close();
}
