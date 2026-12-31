import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { rpc } from './bridge';

type Job = { running: boolean; paused: boolean; done: number; total: number; failed: string[]; eta: number; error: string };
const call = (action: string, q?: object) => rpc('batch', action, q ?? {});
const box = 'rounded-md border border-zinc-600 px-3 py-1.5 disabled:opacity-40';

export function BatchModal({ work }: { work: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [stage, setStage] = useState('line');
  const [lora, setLora] = useState('');
  const [loras, setLoras] = useState<string[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState('');
  const guard = (fn: () => Promise<void>) => () => { setError(''); fn().catch((e: Error) => setError(e.message)); };

  useEffect(() => {
    const poll = () => void call('state').then(setJob, () => {});
    poll();
    const t = setInterval(poll, 2000);
    return () => clearInterval(t);
  }, []);

  const show = () => {
    setOpen(true);
    guard(async () => {
      if (!output) setOutput(await call('defaultOutput', { work }));
      setLoras(await call('loras').catch(() => []));
    })();
  };
  const pick = (set: (v: string) => void, isInput: boolean) => guard(async () => {
    const dir = await call('pick');
    if (!dir) return;
    set(dir);
    if (isInput) setCount(await call('count', { dir }));
  });
  const folder = (label: string, dir: string, set: (v: string) => void, isInput: boolean) => (
    <div className="space-y-1">
      <div className="flex gap-2">
        <button className={box} onClick={pick(set, isInput)}>{label}</button>
        <button className={box} disabled={!dir} onClick={guard(async () => { await call('open', { dir }); })}>폴더 열기</button>
      </div>
      <p className="break-all text-zinc-400">{dir || '선택된 폴더가 없습니다.'}</p>
    </div>
  );
  const percent = job?.total ? Math.round((job.done / job.total) * 100) : 0;

  return <>
    <button onClick={show}>폴더 일괄 마감(Batch)</button>
    {createPortal(<>
      {open && <div className="fixed inset-0 z-[2000] grid place-items-center bg-black/60">
        <div role="dialog" aria-label="폴더 일괄 마감" className="w-[min(92vw,460px)] space-y-3 rounded-xl bg-zinc-900 p-4 text-sm text-zinc-100">
          <div className="flex justify-between"><b>폴더 일괄 마감</b><button aria-label="닫기" onClick={() => setOpen(false)}>✕</button></div>
          {folder('원고(데생) 폴더 선택', input, setInput, true)}
          {count !== null && <p>총 {count}장의 데생 파일 인식됨</p>}
          {folder('저장 폴더 선택', output, setOutput, false)}
          <select className={box + ' w-full bg-zinc-800'} aria-label="작업 단계" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="line">펜선 마감</option><option value="color">풀컬러 완성</option><option value="upscale">업스케일 고화질화</option>
          </select>
          <select className={box + ' w-full bg-zinc-800'} aria-label="화풍 LoRA" value={lora} disabled={stage === 'upscale'} onChange={(e) => setLora(e.target.value)}>
            <option value="">화풍 LoRA 없음</option>{loras.map((l) => <option key={l}>{l}</option>)}
          </select>
          <button className={box + ' w-full bg-emerald-600'} disabled={!count || !output || job?.running}
            onClick={guard(async () => setJob(await call('start', { input, output, stage, lora })))}>백그라운드 무인 작업 시작</button>
          {error && <p className="text-red-400">{error}</p>}
        </div>
      </div>}
      {job && (job.running || job.total > 0 || job.error) && <div className="fixed bottom-16 left-3 z-[1999] w-72 space-y-1 rounded-lg bg-zinc-900 p-3 text-xs text-zinc-100 shadow-lg">
        <p>{job.running ? (job.paused ? '일시정지' : '진행 중') : '작업 종료'}: {job.done} / {job.total}장 완료{job.running && job.eta > 0 && ` · 남은 시간 약 ${job.eta}분`}</p>
        <progress className="w-full" value={percent} max={100} />
        {job.failed.length > 0 && <p className="text-amber-300">실패 {job.failed.length}장 (다시 시작하면 재시도)</p>}
        {job.error && <p className="text-red-400">{job.error}</p>}
        {job.running && <button className={box} onClick={guard(async () => setJob(await call('pause')))}>{job.paused ? '이어하기' : '일시정지'}</button>}
      </div>}
    </>, document.body)}
  </>;
}
