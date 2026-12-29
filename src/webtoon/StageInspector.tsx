// 공정 단계별 옵션 패널: 가이드, 데생 레이어, 팔레트, 말풍선, 효과 일괄 적용.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { importedToNodes } from './files';
import { loadMeta, saveMeta } from './storage';
import { H, W, SHAPE_LABEL, type BubbleShape, type Cut } from './types';

let guide = { point: 0, body: 0 };
const subs = new Set<() => void>();
const setGuide = (p: Partial<typeof guide>) => { guide = { ...guide, ...p }; subs.forEach((f) => f()); };
const useGuide = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => guide, () => guide);

/** 투시선·비율 가이드. 편집 화면에만 보이고 내보내지 않습니다. */
export function Guides() {
  const g = useGuide();
  const points = g.point === 1 ? [[400, 480]] : g.point === 2 ? [[0, 480], [800, 480]] : g.point === 3 ? [[0, 420], [800, 420], [400, 1200]] : [];
  return <svg viewBox="0 0 800 1200" className="absolute inset-0 size-full" style={{ pointerEvents: 'none' }}>
    {points.map(([x, y], p) => Array.from({ length: 24 }, (_, i) => <line key={`${p}-${i}`} x1={x} y1={y} x2={x! + 1500 * Math.cos((i * Math.PI) / 12)} y2={y! + 1500 * Math.sin((i * Math.PI) / 12)} stroke="#2f7fc1" strokeOpacity="0.3" />))}
    {g.body > 0 && Array.from({ length: Math.ceil(g.body) + 1 }, (_, i) => <line key={i} x1="200" x2="600" y1={100 + (i * 1000) / g.body} y2={100 + (i * 1000) / g.body} stroke="#e53935" strokeOpacity="0.5" />)}
  </svg>;
}

interface Extra { effects: { id: string; name: string; src: string }[]; colors: string[] }
function useExtra() {
  const [data, setData] = useState<Extra | null>(null); // null이면 아직 못 읽은 상태라 저장하지 않습니다.
  useEffect(() => { loadMeta<Extra>('extra').then((v) => setData(v ?? { effects: [], colors: [] })).catch(() => toast.error('등록 자료를 읽지 못했습니다.')); }, []);
  const save = (fn: (d: Extra) => Extra) => {
    if (!data) return;
    const next = fn(data);
    setData(next);
    saveMeta('extra', next).catch(() => toast.error('저장에 실패했습니다.'));
  };
  return [data ?? { effects: [], colors: [] }, save] as const;
}

/** 이미지를 컷 크기에 맞춘 캔버스로 만듭니다. */
function toCanvas(src?: string) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  if (!src) return Promise.resolve(c);
  return new Promise<HTMLCanvasElement>((ok, no) => {
    const img = new Image();
    img.onload = () => { const k = Math.min(W / img.width, H / img.height); c.getContext('2d')!.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k); ok(c); };
    img.onerror = () => no(new Error('image'));
    img.src = src;
  });
}

const Box = ({ title, children }: { title: string; children: ReactNode }) => <details open className="rounded-md border p-2"><summary className="cursor-pointer font-bold">{title}</summary><div className="mt-2 flex flex-wrap items-center gap-2">{children}</div></details>;
const Btn = ({ on, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) => <button className={'chip' + (on ? ' on' : '')} onClick={onClick}>{children}</button>;

export function StageSide({ stage, tree, exportFile }: { stage: number; tree: ReactNode; exportFile: (kind: string) => Promise<void> }) {
  const s = useStudio();
  const g = useGuide();
  const [picked, setPicked] = useState('');
  const [tab, setTab] = useState<'opt' | 'tree'>('opt');
  const [extra, save] = useExtra();
  useEffect(() => { if (stage !== 2) setGuide({ point: 0, body: 0 }); }, [stage]);
  if (stage < 2) return <>{tree}</>;
  const cut = s.cut;
  const sketch = cut?.nodes.find((n) => n.kind === 'target' && n.name === '데생');

  const addLayer = async (cuts: Cut[], title: string, src?: string) => {
    try {
      for (const target of cuts) {
        const added = importedToNodes(title, [{ group: title, name: title, canvas: await toCanvas(src) }]);
        for (const [id, c] of added.canvases) { s.layers.set(id, c); s.touch(target.id, id); }
        s.updateCut(`${title} 추가`, target.id, (c) => ({ ...c, nodes: [...c.nodes, ...added.nodes] }));
        if (target.id === cut?.id) s.setSel({ nodeId: added.canvases[0]?.[0] ?? null });
      }
      toast.success(`${cuts.length}개 컷에 ‘${title}’ 레이어를 추가했습니다.`);
    } catch { toast.error('레이어를 추가하지 못했습니다.'); }
  };
  const patchSketch = (p: { opacity?: number; visible?: boolean; locked?: boolean }) => cut && sketch && s.updateCut('데생 레이어 설정', cut.id, (c) => ({ ...c, nodes: c.nodes.map((n) => (n.id === sketch.id ? { ...n, ...p } : n)) }));
  const pen = (name: string, color?: string) => { s.setTool('brush'); s.setPen(name); if (color) s.setColor(color); };
  const size = <label className="flex w-full gap-2">굵기 {s.size}px<input type="range" min="1" max="100" className="flex-1" value={s.size} onChange={(e) => s.setSize(+e.target.value)} /></label>;

  return <div className="flex w-80 shrink-0 flex-col border-l bg-card text-sm">
    <div className="flex gap-2 p-2"><Btn on={tab === 'opt'} onClick={() => setTab('opt')}>공정 옵션</Btn><Btn on={tab === 'tree'} onClick={() => setTab('tree')}>레이어 트리</Btn></div>
    {tab === 'tree' ? <div className="flex min-h-0 flex-1 justify-center">{tree}</div> : <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
      {stage === 2 && <>
        <Box title="러프 도구"><Btn onClick={() => pen('연필', '#3a6ea5')}>파란 연필</Btn><Btn onClick={() => { pen('연필', '#333333'); s.setSize(18); }}>목탄 느낌</Btn>{size}</Box>
        <Box title="데생 레이어">{sketch ? <><Btn on={sketch.visible} onClick={() => patchSketch({ visible: !sketch.visible })}>표시</Btn><Btn on={sketch.locked} onClick={() => patchSketch({ locked: !sketch.locked })}>잠금</Btn><label className="flex w-full gap-2">투명도<input type="range" min="0.1" max="1" step="0.1" className="flex-1" value={sketch.opacity} onChange={(e) => patchSketch({ opacity: +e.target.value })} /></label></> : <Btn onClick={() => cut && void addLayer([cut], '데생')}>＋ 데생 레이어 만들기</Btn>}</Box>
        <Box title="투시선·비율">{[0, 1, 2, 3].map((n) => <Btn key={n} on={g.point === n} onClick={() => setGuide({ point: n })}>{n ? `${n}점` : '끔'}</Btn>)}{[[0, '비율 끔'], [8, '8등신'], [2.5, 'SD']].map(([n, label]) => <Btn key={label} on={g.body === n} onClick={() => setGuide({ body: n as number })}>{label}</Btn>)}<Btn on={s.ws.onion} onClick={() => s.patchWs({ onion: !s.ws.onion })}>어니언 스킨(이전 컷)</Btn></Box>
      </>}
      {stage === 3 && <>
        <Box title="펜선"><Btn onClick={() => pen('G펜', '#1b1b1f')}>G펜</Btn><Btn onClick={() => pen('둥근펜', '#1b1b1f')}>둥근펜</Btn><Btn onClick={() => pen('먹선', '#000000')}>먹선</Btn>{size}</Box>
        {sketch && <Box title="데생 밑그림"><Btn on={sketch.visible} onClick={() => patchSketch({ visible: !sketch.visible })}>표시</Btn><Btn onClick={() => patchSketch({ opacity: 0.3, locked: true, visible: true })}>흐리게 잠금</Btn></Box>}
      </>}
      {stage === 4 && <>
        <Box title="채색 도구"><Btn on={s.tool === 'fill'} onClick={() => s.setTool('fill')}>채우기</Btn><Btn on={s.tool === 'lasso'} onClick={() => s.setTool('lasso')}>올가미</Btn><Btn on={s.tool === 'brush'} onClick={() => s.setTool('brush')}>브러시</Btn>{size}</Box>
        <Box title="내 팔레트">{extra.colors.map((c) => <button key={c} aria-label={c} className="size-4 rounded-full border" style={{ background: c }} onClick={() => s.setColor(c)} />)}<Btn onClick={() => save((d) => ({ ...d, colors: [...new Set([...d.colors, s.color])] }))}>＋ 지금 색 저장</Btn></Box>
      </>}
      {stage === 5 && <>
        <Box title="이 컷의 말풍선 모양">{(Object.keys(SHAPE_LABEL) as BubbleShape[]).map((shape) => <Btn key={shape} onClick={() => cut && s.updateCut('말풍선 모양', cut.id, (c) => ({ ...c, bubbles: c.bubbles.map((b) => (!s.sel.bubbleId || b.id === s.sel.bubbleId ? { ...b, shape } : b)) }))}>{SHAPE_LABEL[shape]}</Btn>)}<span>말풍선을 고르면 그것만, 아니면 컷 전체가 바뀝니다.</span></Box>
        <Box title="내보내기"><Btn onClick={() => void exportFile('png')}>컷 PNG</Btn><Btn onClick={() => void exportFile('scene')}>장면 세로 PNG</Btn><Btn onClick={() => void exportFile('psd')}>PSD</Btn><Btn onClick={() => void exportFile('psb')}>PSB</Btn></Box>
      </>}
      <Box title="내 효과">
        <div className="fx-grid">{extra.effects.map((f) => <button key={f.id} type="button" title={f.name} aria-label={f.name} aria-pressed={picked === f.id} className={'fx' + (picked === f.id ? ' on' : '')} onClick={() => setPicked(f.id)}><img src={f.src} alt="" /></button>)}</div>
        {extra.effects.filter((f) => f.id === picked).map((f) => <div key={f.id} className="flex w-full flex-wrap gap-2"><b className="w-full">{f.name}</b><Btn onClick={() => cut && void addLayer([cut], f.name, f.src)}>이 컷에 적용</Btn><Btn onClick={() => confirm('이 장면의 모든 컷에 적용할까요?') && void addLayer(s.scene?.cuts ?? [], f.name, f.src)}>장면 전체에 적용</Btn><Btn onClick={() => confirm('효과를 삭제할까요?') && save((d) => ({ ...d, effects: d.effects.filter((x) => x.id !== f.id) }))}>삭제</Btn></div>)}
        <label className="cursor-pointer rounded-md border border-dashed px-2 py-1">＋ 효과 이미지 등록(투명 PNG)<input type="file" accept="image/*" className="hidden" onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          const r = new FileReader();
          r.onload = () => save((d) => ({ ...d, effects: [...d.effects, { id: `${Date.now()}`, name: file.name.replace(/\.\w+$/, ''), src: String(r.result) }] }));
          r.readAsDataURL(file);
        }} /></label>
      </Box>
    </div>}
  </div>;
}
