// 1~5단계 우측 하단 고정: 다음 단계 변환과 단계 직행.
import { useState } from 'react';
import { useStudio } from './store';

const NAMES = ['① 스토리', '② 콘티', '③ 데생', '④ 펜터치', '⑤ 채색', '⑥ 완성'];

export function StageFooter({ stage, goStage }: { stage: number; goStage: (i: number) => void }) {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  if (stage > 4) return null;
  const jump = (to: number) => {
    setOpen(false);
    // 스토리에서는 컷을 먼저 나눠야 합니다.
    if (stage === 0 && to > 0) { dispatchEvent(new CustomEvent('tp-conti', { detail: to })); return; }
    goStage(to);
    if (to === 0) return;
    const ids = s.doc.scenes.flatMap((sc) => sc.cuts).filter((c) => c.note || c.bubbles.length || c.nodes.some((n) => n.name === '원본 그림' || n.name === 'AI 그림')).map((c) => c.id);
    setTimeout(() => dispatchEvent(new CustomEvent('tp-generate', { detail: ids })), 300);
  };
  const btn = 'rounded-lg border px-3 py-2 text-xs font-bold';
  return <div className="bg-card text-card-foreground" style={{ position: 'fixed', right: 8, bottom: 8, zIndex: 45, display: 'flex', gap: 6, padding: 6, borderRadius: 12, border: '1px solid var(--border)' }}>
    <button type="button" className={btn + ' bg-primary text-primary-foreground'} onClick={() => jump(stage + 1)}>다음 단계로 변환 ▶</button>
    <button type="button" className={btn} aria-expanded={open} onClick={() => setOpen(!open)}>⚡ 단계 직행 ▼</button>
    {open && <div className="bg-popover" style={{ position: 'absolute', right: 0, bottom: '110%', display: 'flex', flexDirection: 'column', padding: 6, borderRadius: 10, border: '1px solid var(--border)', minWidth: 140 }}>
      {NAMES.map((n, i) => <button key={n} type="button" disabled={i === stage} className="rounded-md px-3 py-1 text-left text-xs hover:bg-accent disabled:opacity-40" onClick={() => jump(i)}>{n}</button>)}
    </div>}
  </div>;
}
