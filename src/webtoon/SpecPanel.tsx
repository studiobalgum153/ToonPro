import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { bridged, rpc, writeLocal } from './bridge';
import { setTargetCuts } from './workSpec';

type Kind = 'webtoon' | 'page' | 'sns' | 'video';
export type Spec = { kind: Kind; mode: string; preset: string; w: number; h: number; count: number; per: number; gap: number; fps: number; dpi: number; gen: [number, number] };
const KINDS: Record<Kind, { label: string; presets: [string, number, number][] }> = {
  webtoon: { label: '웹툰 (세로 스크롤)', presets: [['네이버 웹툰 표준', 690, 20000], ['네이버 웹툰 고화질', 1600, 40000], ['카카오 720px', 720, 20000], ['카카오 1440px', 1440, 40000], ['레진/범용', 800, 20000]] },
  page: { label: '출판 만화 / 페이지형', presets: [['상업 원고지 B4 (600dpi)', 6071, 8598], ['원고지 A4 (600dpi)', 4961, 7016], ['단행본 신국판', 3591, 5315], ['단행본 46판', 3024, 4441]] },
  sns: { label: 'SNS / 인스타툰 / 컷만화', presets: [['인스타툰 정사각형', 1080, 1080], ['인스타 세로형', 1080, 1350], ['4컷 만화 세로형', 1080, 3840], ['X/커뮤니티 가로형', 1600, 900]] },
  video: { label: '애니메이션 / 영상', presets: [['FHD 가로형', 1920, 1080], ['4K UHD', 3840, 2160], ['쇼츠/릴스 세로형', 1080, 1920], ['시네마 와이드', 2560, 1080]] },
};
const kindOf = (mode: string): Kind => (mode === '웹툰' ? 'webtoon' : mode === '만화' ? 'page' : mode === '애니메이션' || mode === '광고' ? 'video' : 'sns');
const make = (mode: string, kind = kindOf(mode)): Spec => {
  const [preset, w, h] = KINDS[kind].presets[0]!;
  return { kind, mode, preset, w, h, count: kind === 'webtoon' ? 50 : 1, per: kind === 'video' || kind === 'webtoon' ? 1 : 4, gap: 100, fps: 24, dpi: 600, gen: [832, 1216] };
};
// 컷 한 칸의 비율을 SDXL에 맞는 약 100만 화소 크기로 바꾼다
function genSize(s: Spec): [number, number] {
  let ratio = s.w / s.h;
  if (s.kind === 'webtoon') ratio = s.w / Math.max(1, s.h / s.count - s.gap);
  else if (s.kind !== 'video' && s.per > 1) { const cols = s.per >= 4 ? 2 : 1; ratio = (s.w / cols) / (s.h / Math.ceil(s.per / cols)); }
  ratio = Math.min(2.4, Math.max(0.42, ratio));
  const round = (v: number) => Math.round(v / 64) * 64;
  return [round(1024 * Math.sqrt(ratio)), round(1024 / Math.sqrt(ratio))];
}
const file = (title: string) => `toonpro/${title.replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+|[. ]+$/g, '').trim() || '제목없음'}/project.json`;

export function SpecPanel({ mode }: { mode: string }) {
  const s = useStudio();
  const saved = (s.doc as { spec?: Spec }).spec;
  const [form, setForm] = useState<Spec>(() => saved ?? make(mode));
  const put = (spec: Spec) => s.updateDoc('작품 규격', (d) => ({ ...d, spec }));
  const key = `${s.doc.title}|${s.doc.scenes[0]?.id}`;

  // 작품을 전환하면 저장된 규격을 불러오고, 없으면 같은 작품의 project.json을 읽는다
  useEffect(() => {
    if (saved) { setForm(saved); dispatchEvent(new CustomEvent('tp-mode', { detail: saved.mode })); return; }
    setForm(make(mode));
    let stale = false;
    if (s.loaded && bridged()) void rpc('fs:read', file(s.doc.title)).then((r) => {
      if (stale) return;
      const spec: Spec = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.$b), (c) => c.charCodeAt(0))));
      put(spec); setForm(spec); dispatchEvent(new CustomEvent('tp-mode', { detail: spec.mode }));
    }, () => {});
    return () => { stale = true; };
  }, [key, s.loaded]);
  // 저장된 규격이 없는 작품에서 콘텐츠를 바꾸면 그 종류의 메뉴로 전환
  useEffect(() => { setForm((f) => (f.mode === mode ? f : saved?.mode === mode ? saved : make(mode))); }, [mode]);
  useEffect(() => { setTargetCuts(saved?.kind === 'webtoon' ? saved.count : saved?.kind === 'sns' ? saved.count * saved.per : 0); }, [saved]);

  const set = (p: Partial<Spec>) => setForm((f) => ({ ...f, ...p }));
  const apply = async () => {
    const spec = { ...form, mode, gen: genSize(form) };
    put(spec);
    try {
      if (!bridged()) throw new Error();
      await writeLocal(file(s.doc.title), JSON.stringify(spec));
      toast.success('작품 규격을 project.json에 저장했습니다.');
    } catch { toast.success('작품 규격을 작업 파일에 적용했습니다. (project.json은 Bridge 연결 시 저장)'); }
  };
  const num = (label: string, k: 'w' | 'h' | 'count' | 'per' | 'gap' | 'dpi', min = 1) => <label className="flex items-center justify-between gap-1">{label}
    <input type="number" min={min} className="w-24 rounded border bg-transparent px-1" value={form[k]} onChange={(e) => set({ [k]: Math.max(min, +e.target.value || min), ...((k === 'w' || k === 'h') && { preset: '직접 입력' }) })} /></label>;

  return <details className="tp-acc text-xs" open><summary>📐 작품 규격 · 컷 레이아웃 설정</summary>
    <div className="tp-acc-body space-y-1" style={{ maxHeight: '40vh', overflow: 'auto' }}>
      <select aria-label="콘텐츠 종류" value={form.kind} onChange={(e) => setForm(make(mode, e.target.value as Kind))}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      <select aria-label="규격 프리셋" value={form.preset} onChange={(e) => { const p = KINDS[form.kind].presets.find((x) => x[0] === e.target.value); set(p ? { preset: p[0], w: p[1], h: p[2] } : { preset: '직접 입력' }); }}>
        {KINDS[form.kind].presets.map(([n, w]) => <option key={n} value={n}>{n} (가로 {w}px)</option>)}<option>직접 입력</option></select>
      {num('가로(px)', 'w')}{num(form.kind === 'webtoon' ? '스크롤 길이(px)' : '세로(px)', 'h')}
      {form.kind === 'webtoon' && <>{num('1화 목표 컷 수', 'count')}{num('컷 간 여백(px)', 'gap', 0)}</>}
      {form.kind === 'page' && <>{num('DPI', 'dpi', 72)}<label className="flex justify-between">페이지당 컷 수<select value={form.per} onChange={(e) => set({ per: +e.target.value })}>{[4, 5, 6, 8].map((n) => <option key={n} value={n}>{n}컷</option>)}<option value={1}>자유 분할</option></select></label></>}
      {form.kind === 'sns' && <>{num('1회 슬라이드 수', 'count')}{num('장당 컷 수', 'per')}</>}
      {form.kind === 'video' && <><label className="flex justify-between">프레임 속도<select value={form.fps} onChange={(e) => set({ fps: +e.target.value })}>{[12, 24, 30].map((n) => <option key={n} value={n}>{n}fps</option>)}</select></label>{num('씬당 컷 수', 'per')}</>}
      <p>AI 생성 크기: {genSize(form).join(' × ')}</p>
      <button type="button" onClick={() => void apply()}>작품 규격 적용 및 저장</button>
    </div>
  </details>;
}
