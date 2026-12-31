import { useState } from 'react';
import { StyleVaultCard } from './StyleVault';
import { loadTransform, saveTransform, type SketchType, type Transform } from './ruleAssembler';

const SKETCH: [SketchType, string][] = [['line', '정밀 선화 / 펜선'], ['realistic', '극화체 / 실사 비율 데생'], ['rough', '러프 콘티 / 졸라맨 / 3D 마네킹']];
const LEVEL = [[1, '원본 데생 충실'], [2, '균형 변환'], [3, '화풍 적극 변환']] as const;
const HINT: Record<SketchType, string> = { line: '적극 변환: 극화체·반실사 쪽으로 바꿉니다.', realistic: '적극 변환: 만화체 비율로 바꿉니다.', rough: '적극 변환: 뼈대만 남기고 새로 그립니다.' };

export function StyleTransformControl() {
  const [t, setT] = useState(loadTransform);
  const [lora, setLora] = useState(() => Number(localStorage.getItem('tp.loraStrength') ?? 0.85));
  const set = (p: Partial<Transform>) => { const next = { ...t, ...p }; setT(next); saveTransform(next); };
  return <><StyleVaultCard />
  <fieldset className="space-y-2 border-b p-2 text-xs">
    <legend className="font-bold">스타일 변환</legend>
    <label className="block">밑그림 유형
      <select className="w-full rounded-md border bg-card p-1" value={t.sketch} onChange={(e) => set({ sketch: e.target.value as SketchType })}>
        {SKETCH.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></label>
    <div className="flex gap-1">{LEVEL.map(([n, label]) => <button type="button" key={n} aria-pressed={t.level === n}
      className={`flex-1 rounded-md border px-1 py-1 ${t.level === n ? 'bg-primary text-primary-foreground' : ''}`} onClick={() => set({ level: n, fine: 0 })}>{label}</button>)}</div>
    <label className="block">선 유지 미세조절 {t.fine > 0 ? '+' : ''}{t.fine.toFixed(2)}
      <input type="range" className="w-full" min={-0.2} max={0.2} step={0.05} value={t.fine} onChange={(e) => set({ fine: +e.target.value })} /></label>
    <label className="block">학습 화풍(LoRA) 강도 {lora.toFixed(2)}
      <input type="range" className="w-full" min={0.3} max={1.2} step={0.05} value={lora} onChange={(e) => { setLora(+e.target.value); localStorage.setItem('tp.loraStrength', e.target.value); }} /></label>
    <p className="text-muted-foreground">{HINT[t.sketch]}</p>
  </fieldset></>;
}
