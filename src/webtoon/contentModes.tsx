// 콘텐츠 모드 관리와 상단 MODE 캡슐
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useStates } from './engineGate';
import { FLOW } from './studio';
import { MODES } from './Shell';
import { store } from './configStore';
import { FloatWindow } from './FloatWindow';
import { PresetManager } from './PresetManager';

export type ModeCfg = { id: string; icon: string; color: string; stages: string; paper: string; on: boolean; custom?: boolean };
const LOOK: Record<string, [string, string]> = { 웹툰: ['📱', '#10b981'], 만화: ['📖', '#4f6df5'], 일러스트: ['🎨', '#8b5cf6'], 광고: ['📣', '#d97706'], 유튜브: ['▶️', '#f43f5e'], 동영상: ['🎬', '#f43f5e'], 애니메이션: ['🎞️', '#f59e0b'], 사운드: ['🎧', '#06b6d4'] };
const LABEL: Record<string, string> = { 만화: '출판 만화', 애니메이션: '2D 애니메이션', 사운드: '사운드 / 오디오' };
export const label = (id: string) => LABEL[id] ?? id;
// 순환 import에 안전하도록 처음 화면을 그릴 때 만듭니다.
let origin: typeof FLOW = {};
const make = () => {
  origin = { ...FLOW };
  const base0: ModeCfg[] = Object.keys(origin).map((id) => ({ id, icon: LOOK[id]?.[0] ?? '✨', color: LOOK[id]?.[1] ?? '#64748b', stages: origin[id]!.map((s) => s.name).join(','), paper: '', on: true }));
  return store<ModeCfg[]>('tp.content', base0, (list) => {
    for (const m of list) {
      const base = origin[m.id] ?? origin['웹툰']!, names = m.stages.split(',').map((n) => n.trim().replace('동화(중할)', '동화(중간)'));
      const steps = base.map((s, i) => ({ ...s, name: names[i] ?? '' })).filter((s) => s.name);
      FLOW[m.id] = steps.length ? steps : base;
      MODES[m.id] = base.map((s, i) => names[i] || s.name);
    }
  });
};
let made: ReturnType<typeof make> | undefined;
export const modeStore = () => (made ??= make());

type Box = { top: number; right: number; width: number };
export function ModeCapsule({ mode, editing, picking, setMode, onPick, onClose, onEdit }: { mode: string; editing: boolean; picking: boolean; setMode: (m: string) => void; onPick: () => void; onClose: () => void; onEdit: () => void }) {
  const modes = modeStore().use();
  const cur = modes.find((m) => m.id === mode);
  const gate = useStates();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Box>();
  // 저장 버튼 왼쪽의 빈 자리에 맞춥니다. 자리가 좁으면 탭 위로 겹쳐 넓힙니다.
  useEffect(() => {
    if (!picking) return;
    const place = () => {
      const save = document.querySelector('.clip-save')?.getBoundingClientRect();
      const me = root.current!.getBoundingClientRect();
      const edge = save?.left ? save.left - 6 : me.right;
      const used = save?.left ? document.querySelector('.clip-save')!.previousElementSibling?.getBoundingClientRect().right ?? 0 : 0;
      setAt({ top: me.bottom + 4, right: innerWidth - edge, width: Math.min(edge - 8, Math.max(420, edge - used - 6)) });
    };
    const out = (e: Event) => { const n = e.target as Node; if (!root.current?.contains(n) && !panel.current?.contains(n) && !(n as Element).closest?.('.tp-win,.tp-float')) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    place(); addEventListener('resize', place); addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('resize', place); removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [picking, onClose]);
  const [menu, setMenu] = useState(false);
  const [win, setWin] = useState<'' | 'mode' | 'preset'>('');
  const open = (w: 'mode' | 'preset') => { setWin(w); setMenu(false); };
  return <div ref={root} className={'tp-card tp-mode ' + (editing ? 'edit' : '')} style={{ '--mode': cur?.color ?? '#64748b' } as CSSProperties}>
    <button type="button" className="tp-gear" aria-label="관리" aria-expanded={menu} onClick={() => setMenu(!menu)}>⚙️<small>관리</small></button>
    <button type="button" className="tp-mode-main" title="클릭: 분야 선택 · 더블클릭: 편집 모드" aria-expanded={picking} onClick={(e) => { if (e.detail < 2) onPick(); }} onDoubleClick={() => { onPick(); onEdit(); }}>
      <i aria-hidden>{cur?.icon ?? '✨'}</i><span><small>{editing ? 'MODE · 편집 중' : 'MODE'}</small><b>{label(mode)} ▾</b></span></button>
    <button type="button" title="투니 부르기" aria-label="투니 부르기" style={{ alignSelf: 'center', flex: 'none', width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--border)', fontWeight: 800 }}
      onClick={(e) => dispatchEvent(new CustomEvent('tp-tooni', { detail: e.currentTarget.getBoundingClientRect() }))}>?</button>
    {picking && at && createPortal(<div ref={panel} className="tp-glass tp-mode-pick" aria-label="콘텐츠 분야" style={at}>
      {modes.filter((c) => c.on && (c.id !== '애니메이션' || gate['motion'] !== 'hidden')).map((c) => <button type="button" key={c.id} className={'tp-chip ' + (c.id === mode ? 'on' : '')} style={{ borderColor: c.color }} onClick={() => { setMode(c.id); onClose(); }}>{c.icon} {label(c.id)}</button>)}
      <ModeQuickLinks />
    </div>, document.querySelector('.tp-shell') ?? document.body)}
    {menu && <div className="tp-glass tp-mode-menu">
      <button type="button" onClick={() => open('mode')}>🎛️ 콘텐츠 종류·형식 관리</button>
      <button type="button" onClick={() => open('preset')}>✨ 전체 프리셋 관리</button>
    </div>}
    <FloatWindow top open={win === 'mode'} title="콘텐츠 종류·형식 종합 관리" width={780} onClose={() => setWin('')}>{win === 'mode' && <ModeManager />}</FloatWindow>
    <FloatWindow top open={win === 'preset'} title="프리셋 종합 관리" width={780} onClose={() => setWin('')}>{win === 'preset' && <PresetManager mode={mode} />}</FloatWindow>
  </div>;
}
export function ModeQuickLinks() {
  const [win, setWin] = useState<'' | 'mode' | 'preset'>('');
  return <>
    <button type="button" className="tp-chip" onClick={() => setWin('mode')}>🎛️ 콘텐츠 종류·형식 관리</button>
    <button type="button" className="tp-chip" onClick={() => setWin('preset')}>✨ 전체 프리셋 관리</button>
    <FloatWindow top open={!!win} title={win === 'mode' ? '콘텐츠 종류·형식 종합 관리' : '프리셋 종합 관리'} width={780} onClose={() => setWin('')}>
      {win === 'mode' ? <ModeManager /> : win === 'preset' ? <PresetManager mode="웹툰" /> : null}</FloatWindow>
  </>;
}

function ModeManager() {
  const list = modeStore().use();
  const [add, setAdd] = useState({ id: '', icon: '✨', color: '#3b82f6' });
  const put = (i: number, p: Partial<ModeCfg>) => modeStore().set(list.map((m, n) => (n === i ? { ...m, ...p } : m)));
  const move = (i: number, d: number) => { const v = [...list], j = i + d; if (j < 0 || j >= v.length) return; [v[i], v[j]] = [v[j]!, v[i]!]; modeStore().set(v); };
  const create = () => {
    const id = add.id.trim();
    if (!id || /[:,]/.test(id) || list.some((m) => m.id === id)) return alert('비어 있지 않고 겹치지 않는 이름을 입력해 주세요 (: , 제외).');
    modeStore().set([...list, { ...add, id, stages: origin['웹툰']!.map((s) => s.name).join(','), paper: '', on: true, custom: true }]);
    setAdd({ ...add, id: '' });
  };
  return <div className="tp-hub">
    {list.map((m, i) => <fieldset key={m.id} className="tp-row2">
      <legend><input type="checkbox" role="switch" checked={m.on} onChange={(e) => put(i, { on: e.target.checked })} /> {label(m.id)} 메뉴 노출</legend>
      <div><input aria-label="아이콘" size={3} value={m.icon} onChange={(e) => put(i, { icon: e.target.value })} />
        <input type="color" aria-label="테마 컬러" value={m.color} onChange={(e) => put(i, { color: e.target.value })} />
        <button className="tp-chip" onClick={() => move(i, -1)}>▲</button><button className="tp-chip" onClick={() => move(i, 1)}>▼</button>
        {m.custom && <button className="tp-chip" onClick={() => { if (confirm(`'${m.id}' 모드를 삭제할까요?`)) modeStore().set(list.filter((x) => x.id !== m.id)); }}>삭제</button>}</div>
      <label>진행 단계 (쉼표 구분, 빈칸은 숨김)<input value={m.stages} onChange={(e) => put(i, { stages: e.target.value })} /></label>
      <label>기본 원고 규격 메모<input value={m.paper} placeholder="800×1280px" onChange={(e) => put(i, { paper: e.target.value })} /></label>
    </fieldset>)}
    <div><input placeholder="새 콘텐츠 이름" value={add.id} onChange={(e) => setAdd({ ...add, id: e.target.value })} />
      <input aria-label="아이콘" size={3} value={add.icon} onChange={(e) => setAdd({ ...add, icon: e.target.value })} />
      <input type="color" aria-label="테마 컬러" value={add.color} onChange={(e) => setAdd({ ...add, color: e.target.value })} />
      <button className="tp-chip on" onClick={create}>+ 새 콘텐츠 모드</button></div>
  </div>;
}
