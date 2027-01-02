// 상단 배지·미리보기·애니메이션 콘솔이 함께 쓰는 작품 규격(저장 위치: 작업 파일의 spec)
import { FloatWindow } from './FloatWindow';
import { useStudio } from './store';
import { KINDS, make, persistSpec, resizeSpec, type Spec } from './SpecPanel';

export function useSpecSize(mode: string) {
  const s = useStudio();
  const saved = (s.doc as { spec?: Spec }).spec;
  const spec = saved ?? make(mode);
  const apply = (w: number, h: number) => {
    const next = resizeSpec(w, h, spec);
    s.updateDoc('작품 규격', (d) => ({ ...d, spec: next }));
    persistSpec(s.doc.title, next);
  };
  const scroll = spec.kind === 'webtoon'; // 웹툰은 세로 스크롤이라 가로/세로 전환이 없습니다.
  return { saved, spec, scroll, wide: spec.w > spec.h, apply, swap: () => { if (!scroll && spec.w !== spec.h) apply(spec.h, spec.w); } };
}

export function SpecDialog({ mode, open, onClose }: { mode: string; open: boolean; onClose: () => void }) {
  const { spec, scroll, apply, swap } = useSpecSize(mode);
  return <FloatWindow open={open} title="원고 규격·비율 설정" onClose={onClose} width={380} height={420}>
    {open && <div className="space-y-2 p-3 text-sm">
      <p>현재: {spec.w} × {spec.h}px</p>
      {KINDS[spec.kind].presets.map(([name, w, h]) => <button key={name} type="button" className="tp-chip w-full" onClick={() => apply(w, h)}>{name} ({w}×{h})</button>)}
      <button type="button" className="tp-chip on w-full" disabled={scroll || spec.w === spec.h} onClick={swap}>↔ 가로/세로 전환</button>
    </div>}
  </FloatWindow>;
}
