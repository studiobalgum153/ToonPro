// Step 2: 7번 패널(시작 메뉴 / 7-1 / 7-2), 원클릭 공정 전환, 단계 전용 선 보정
import { codes } from './studio';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { Modal, MODES, useSaved } from './Shell';
import { openInNewTab } from './TabBar';
import { compositeCut, ctx2d } from './render';
import { H, W } from './types';

const fire = (name: string, detail?: unknown) => dispatchEvent(new CustomEvent(name, { detail }));
export type Look = Record<number, { style: string; tool: string }>;

/** 작품 진입 전의 표준 메뉴 */
export function HomeMenu({ onImport }: { onImport: () => void }) {
  const s = useStudio();
  const [pop, setPop] = useState<'edit' | 'as' | null>(null);
  const [name, setName] = useState('');
  const saveAs = async () => {
    try {
      const images = await Promise.all([...s.layers].map(([id, c]) => new Promise<[string, Blob]>((ok, no) => c.toBlob((b) => (b ? ok([id, b]) : no(new Error('blob')))))));
      await openInNewTab({ ...s.doc, title: name.trim() }, images);
      setPop(null); toast.success('새 이름의 작업 탭을 만들었습니다. 저장을 눌러 확정하세요.');
    } catch { toast.error('다른 이름으로 저장하지 못했습니다.'); }
  };
  const print = () => {
    const win = window.open('', '_blank');
    if (!win) return void toast.error('팝업을 허용해 주세요.');
    for (const cut of s.scene?.cuts ?? []) {
      const c = win.document.createElement('canvas'); c.width = W; c.height = H; c.style.cssText = 'width:100%;break-after:page';
      compositeCut(c.getContext('2d')!, cut, s.layers); win.document.body.appendChild(c);
    }
    win.focus(); win.print();
  };
  const rows: [string, () => void][] = [
    ['파일 · 새 작업', () => { fire('tp-tab-new'); }], ['편집', () => setPop('edit')],
    ['불러오기', () => fire('tp-tab-open')], ['PSD·PSB 가져오기', onImport], ['저장하기', () => fire('tp-tab-save')],
    ['다른 이름으로 저장', () => { setName(s.doc.title + ' 사본'); setPop('as'); }], ['인쇄', print], ['환경설정', () => fire('open-settings')],
  ];
  return <div className="tp-next">{rows.map(([t, run]) => <button key={t} className="tp-chip" onClick={run}>{t}</button>)}
    {pop === 'edit' && <Modal title="편집" onClose={() => setPop(null)}><button className="tp-chip" onClick={() => void s.undo()}>실행취소</button><button className="tp-chip" onClick={() => void s.redo()}>다시 실행</button></Modal>}
    {pop === 'as' && <Modal title="다른 이름으로 저장" onClose={() => setPop(null)}><input value={name} onChange={(e) => setName(e.target.value)} /><button className="tp-primary" disabled={!name.trim()} onClick={() => void saveAs()}>저장</button></Modal>}
  </div>;
}

const STORY: [string, string, string][] = [
  ['genre', '장르', '일상,판타지,로맨스,액션,스릴러,드라마,SF,공포,코미디'], ['length', '분량', '단편,중편,장편,단발성 기획'],
  ['amount', '고정 컷 수', '24,8,12,40,60,80'], ['tempo', '연출 방식', '일반 표준,빠른 전개,TV 드라마(엔딩 훅),영화적(미장센·롱테이크)'],
  ['twists', '반전 횟수', '1,0,2,3,4,5'], ['pos', '반전 위치', '클라이맥스 직전,초반 훅,중반 전환점,결말 직전'],
];

/** 7-1의 이야기·콘티 옵션 */
export function TextStage({ stage }: { stage: number }) {
  const s = useStudio();
  const opt = s.doc.plan?.opt ?? {};
  const set = (k: string, v: string) => s.updateDoc('기획 옵션', (d) => ({ ...d, plan: { rows: d.plan?.rows ?? [], opt: { ...d.plan?.opt, [k]: v } } }));
  return <>
    {STORY.map(([k, label, list]) => <label key={k}>{label}<select value={opt[k] ?? list.split(',')[0]} onChange={(e) => set(k, e.target.value)}>{list.split(',').map((v) => <option key={v}>{v}</option>)}</select></label>)}
    <label>참고 작품·분위기<input key={s.doc.title} defaultValue={opt['ref'] ?? ''} onBlur={(e) => set('ref', e.target.value)} /></label>
    <button className="tp-primary" onClick={() => (stage === 0 ? fire('tp-story') : fire('tp-conti', 1))}>적용 · {stage === 0 ? '스토리 작성' : '콘티 다시 만들기'}</button>
  </>;
}

/** 그림 단계의 화풍·도구. next=true면 다음 단계 설정과 실행 버튼입니다. */
export function ArtStage({ mode, stage, next }: { mode: string; stage: number; next?: boolean }) {
  const s = useStudio();
  const target = next ? stage + 1 : stage;
  const [look, setLook] = useSaved<Look>('tp.look', {});
  const [mine, setMine] = useSaved<string[]>('tp.styles', []);
  const [added, setAdded] = useState('');
  if (target > 5) return <p>마지막 단계입니다.</p>;
  const cur = look[target] ?? { style: '만화체', tool: '연필' };
  const put = (p: Partial<typeof cur>) => setLook({ ...look, [target]: { ...cur, ...p } });
  const select = (label: string, value: string, list: string[], on: (v: string) => void): ReactNode => <label>{label}<select value={value} onChange={(e) => on(e.target.value)}>{list.map((v) => <option key={v}>{v}</option>)}</select></label>;
  return <>
    {next && <b>다음 단계: {MODES[mode]![target]}</b>}
    {select('화풍', cur.style, ['만화체', '극화체', '순정만화', ...mine], (style) => put({ style }))}
    {select('표현 도구', cur.tool, ['연필', '샤프', 'G펜', '먹선'], (tool) => put({ tool }))}
    <label>내 스타일 등록<input placeholder="예: 굵은 외곽선, 수채 느낌" value={added} onChange={(e) => setAdded(e.target.value)} /></label>
    <button className="tp-chip" disabled={!added.trim()} onClick={() => { setMine([...new Set([...mine, added.trim()])]); put({ style: added.trim() }); setAdded(''); }}>등록</button>
  </>;
}

/** 4-2: 현재 레이어의 선 보정 (실행취소 가능) */
export function LineFix({ only }: { only?: 'clean' }) {
  const s = useStudio();
  const fix = (kind: 'dust' | 'clean') => {
    const cut = s.cut, leaf = s.leaf, canvas = leaf && s.layers.get(leaf.id);
    if (!cut || !leaf || !canvas) return void toast.error('보정할 그림이 있는 레이어를 선택하세요.');
    if (leaf.locked) return void toast.error('잠긴 레이어입니다.');
    s.recordPixels('선 보정', cut.id, leaf.id);
    const ctx = ctx2d(canvas), img = ctx.getImageData(0, 0, W, H), d = img.data;
    if (kind === 'clean') for (let i = 3; i < d.length; i += 4) d[i] = d[i]! < 60 ? 0 : Math.min(255, d[i]! * 1.4);
    else {
      // 40픽셀 미만의 외딴 점을 지웁니다.
      const seen = new Uint8Array(W * H);
      for (let p = 0; p < W * H; p++) {
        if (seen[p] || !d[p * 4 + 3]) continue;
        const blob = [p]; seen[p] = 1;
        for (let k = 0; k < blob.length; k++) {
          const q = blob[k]!, x = q % W;
          for (const n of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W])
            if (n >= 0 && n < W * H && !seen[n] && d[n * 4 + 3]) { seen[n] = 1; blob.push(n); }
        }
        if (blob.length < 40) for (const q of blob) d[q * 4 + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    s.touch(cut.id, leaf.id);
  };
  return <>{!only && <button className="tp-chip" onClick={() => fix('dust')}>지저분한 선 지우기</button>}<button className="tp-chip" onClick={() => fix('clean')}>{only ? '선 정리' : '깔끔한 선 정리'}</button></>;
}

/** 7번 패널 맨 아래 고정 버튼 */
export function AdvanceBar({ stage, goStage }: { stage: number; goStage: (i: number) => void }) {
  const s = useStudio();
  const mode: string = (() => { try { return JSON.parse(localStorage.getItem('tp.mode') ?? '"웹툰"'); } catch { return '웹툰'; } })();
  const seq = codes(mode), next = seq[seq.indexOf(stage) + 1], last = seq[seq.length - 1]!;
  const go = (to: number) => {
    if (stage === 0) return void fire('tp-conti', to);
    const ids = s.doc.scenes.flatMap((sc) => sc.cuts).filter((c) => c.note || c.bubbles.length || c.nodes.some((n) => n.name === '원본 그림' || n.name === 'AI 그림')).map((c) => c.id);
    try {
      const look = JSON.parse(localStorage.getItem('tp.look') ?? '{}') as Look;
      const carry = look[stage + 1];
      if (carry && to > stage + 1) localStorage.setItem('tp.look', JSON.stringify({ ...look, [to]: carry }));
    } catch { /* 설정 저장 불가 */ }
    goStage(to);
    if (to > 1 && mode !== '사운드') setTimeout(() => fire('tp-generate', ids), 300);
  };
  return <div className="tp-advance">
    <button className="tp-primary" disabled={next === undefined} onClick={() => go(next!)}>{next === undefined ? '마지막 단계입니다' : '적용 / 다음단계 실행'}</button>
    {next !== undefined && next !== last && <button className="tp-chip" onClick={() => go(last)}>최종 완성본으로 직행</button>}
  </div>;
}

/** 펜선 4-2: 펜촉, 손떨림 보정, 선 정리 */
export function InkBar() {
  const s = useStudio();
  const [smooth, setSmooth] = useState(() => Number(localStorage.getItem('tp.smooth') ?? 0.5));
  return <>
    {['G펜', '둥근펜', '먹선'].map((p) => <button key={p} className={'tp-chip ' + (s.pen === p ? 'sel' : '')} onClick={() => { s.setTool('brush'); s.setPen(p); }}>{p}</button>)}
    <label className="tp-chip">손떨림 보정 <input type="range" min="0" max="0.9" step="0.1" value={smooth} onChange={(e) => { setSmooth(+e.target.value); localStorage.setItem('tp.smooth', e.target.value); }} /></label>
    <LineFix only="clean" />
  </>;
}

/** 선택한 레이어의 선 폭을 1px씩 넓히거나 좁힙니다. */
export function LineWidth() {
  const s = useStudio();
  const run = (grow: boolean) => {
    const cut = s.cut, leaf = s.leaf, canvas = leaf && s.layers.get(leaf.id);
    if (!cut || !leaf || !canvas || leaf.locked) return void toast.error('잠기지 않은 선 레이어를 선택하세요.');
    s.recordPixels('선 폭 수정', cut.id, leaf.id);
    const ctx = ctx2d(canvas), img = ctx.getImageData(0, 0, W, H), d = img.data, src = d.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const p = (y * W + x) * 4;
      let best = p;
      for (const q of [p - 4, p + 4, p - W * 4, p + W * 4]) if (grow ? src[q + 3]! > src[best + 3]! : src[q + 3]! < src[best + 3]!) best = q;
      if (best !== p) { if (grow) { d[p] = src[best]!; d[p + 1] = src[best + 1]!; d[p + 2] = src[best + 2]!; } d[p + 3] = src[best + 3]!; }
    }
    ctx.putImageData(img, 0, 0);
    s.touch(cut.id, leaf.id);
  };
  return <><button className="tp-chip" onClick={() => run(true)}>선 굵게</button><button className="tp-chip" onClick={() => run(false)}>선 가늘게</button></>;
}
