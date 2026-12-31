// 중앙 2번 작업창: 순수 작업 공간. 옵션 도구는 별도 창으로 엽니다.
import { useState, type ReactNode } from 'react';
import { FloatWindow } from './FloatWindow';
import { useStudio } from './store';

const TRACK: Record<string, number[]> = { 사운드: [1, 3, 4, 5], 동영상: [1, 2, 5], 애니메이션: [5], 광고: [4, 5], 유튜브: [2, 5] };
export const isTrack = (mode: string, stage: number) => !!TRACK[mode]?.includes(stage);

export function ScriptEditor() {
  const s = useStudio();
  const story = s.doc.story ?? '';
  return <textarea key={story} defaultValue={story} className="tp-script" aria-label="대본" placeholder="대본이나 이야기를 적어 주세요."
    onBlur={(e) => { const v = e.currentTarget.value; if (v !== story) s.updateDoc('스토리 입력', (d) => ({ ...d, story: v })); }} />;
}

export function ExtraTool({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="tp-chip tp-extra" onClick={() => setOpen(true)}>{title}</button>
    <FloatWindow open={open} title={title} onClose={() => setOpen(false)} width={760} height={720}><div className="p-3">{children}</div></FloatWindow>
  </>;
}
