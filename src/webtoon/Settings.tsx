import { useEffect, useState } from 'react';
import { Settings as Gear } from 'lucide-react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { DEFAULTS, loadHidden, loadMap, saveHidden } from './shortcuts';

const GROUPS: [string, [string, string][]][] = [
  ['도구', [['brush', '브러시·펜'], ['eraser', '지우개'], ['lasso', '올가미'], ['fill', '채우기'], ['picker', '스포이드'], ['text', '대사'], ['cut', '컷 분할'], ['bubble', '이동·말풍선'], ['pencil', '연필'], ['hand', '손바닥 이동']]],
  ['편집', [['undo', '실행 취소'], ['redo', '다시 실행'], ['save', '저장'], ['smaller', '브러시 작게'], ['bigger', '브러시 크게']]],
  ['화면', [['zoomIn', '확대'], ['zoomOut', '축소'], ['resetView', '화면 맞춤'], ['flip', '좌우 반전'], ['rotateLeft', '왼쪽 회전'], ['rotateRight', '오른쪽 회전'], ['focus', '집중 모드'], ['palette', '명령 창'], ['settings', '설정 열기']]],
];
const LAYOUTS: [string, string][] = [
  ['default', '미리보기 · 작업창 · 도구'], ['pte', '미리보기 · 도구 · 작업창'], ['ept', '작업창 · 미리보기 · 도구'],
  ['etp', '작업창 · 도구 · 미리보기'], ['tpe', '도구 · 미리보기 · 작업창'], ['tep', '도구 · 작업창 · 미리보기'],
  ['top', '미리보기 위 / 작업창 아래'], ['bottom', '작업창 위 / 미리보기 아래'],
];
const loadLayout = () => { try { const v = localStorage.getItem('layout'); return LAYOUTS.some(([id]) => id === v) ? v! : 'default'; } catch { return 'default'; } };
const show = (k: string) => k.replace(/Key|Digit/g, '').replace('BracketLeft', '[').replace('BracketRight', ']').replace('Equal', '+').replace('Minus', '-');

export function Settings() {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const [map, setMap] = useState(loadMap);
  const [layout, setLayout] = useState(loadLayout);
  useEffect(() => {
    document.documentElement.dataset['layout'] = layout;
    try { localStorage.setItem('layout', layout); } catch { /* 저장 불가 환경 */ }
  }, [layout]);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [hidden, setHidden] = useState(loadHidden);
  const toggle = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id];
    try { saveHidden(next); setHidden(next); } catch { toast.error('설정을 저장하지 못했습니다.'); }
  };

  useEffect(() => {
    const on = () => setOpen(true);
    addEventListener('open-settings', on);
    return () => removeEventListener('open-settings', on);
  }, []);

  const store = (next: Record<string, string>) => {
    try { localStorage.setItem('keys-v3', JSON.stringify(next)); setMap(next); } catch { toast.error('설정을 저장하지 못했습니다.'); }
  };

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (!waiting) { if (e.key === 'Escape') setOpen(false); return; }
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { setWaiting(null); return; }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      const combo = (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code;
      const owner = map[combo];
      if (owner && owner !== waiting) {
        const name = GROUPS.flatMap((g) => g[1]).find(([id]) => id === owner)?.[1] ?? owner;
        if (!confirm(`${show(combo)} 키는 "${name}"에서 사용 중입니다. 옮길까요?`)) { setWaiting(null); return; }
      }
      const next = Object.fromEntries(Object.entries(map).filter(([, action]) => action !== waiting));
      next[combo] = waiting;
      store(next);
      setWaiting(null);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [open, waiting, map]);

  const close = () => { setOpen(false); setWaiting(null); };
  return <>
    <button type="button" className="chip" onClick={() => setOpen(true)}><Gear size={14} style={{ display: 'inline', marginRight: 4 }} />툴·단축키 설정</button>
    {open && <div style={{ position: 'fixed', inset: 0, zIndex: 90, background: '#0008', display: 'grid', placeItems: 'center', padding: 16 }} onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="프로그램 설정" onClick={(e) => e.stopPropagation()} className="bg-card text-card-foreground" style={{ width: 'min(560px,100%)', maxHeight: '85vh', overflow: 'auto', borderRadius: 12, padding: 20, fontSize: 13 }}>
        <div className="flex items-center justify-between"><h2 style={{ fontSize: 18, fontWeight: 700 }}>프로그램 설정</h2><Btn onClick={close}>닫기</Btn></div>
        <label className="mt-3 flex gap-2"><input type="checkbox" checked={s.ws.autosave} onChange={(e) => s.patchWs({ autosave: e.target.checked })} />자동 저장</label>
        <h3 className="mt-4" style={{ fontWeight: 700 }}>화면 배치</h3>
        <div className="mt-2 flex flex-wrap gap-2">{LAYOUTS.map(([id, name]) => <button key={id} type="button" aria-pressed={layout === id} className={'chip' + (layout === id ? ' on' : '')} onClick={() => setLayout(id)}>{name}</button>)}</div>
        <p className="mt-3 text-muted-foreground">도구의 체크를 끄면 프로 모드 툴바에서 숨깁니다. 바꿀 단축키를 누른 뒤 새 키를 입력하세요. Esc는 취소입니다.</p>
        {GROUPS.map(([title, rows]) => <section key={title} className="mt-4"><h3 style={{ fontWeight: 700 }}>{title}</h3>
          {rows.map(([id, name]) => <div key={id} className="flex items-center justify-between py-1">{title === '도구'
              ? <label className="flex gap-2"><input type="checkbox" checked={!hidden.includes(id)} onChange={() => toggle(id)} />{name}</label>
              : <span>{name}</span>}
            <Btn onClick={() => setWaiting(id)}>{waiting === id ? '키를 누르세요' : Object.keys(map).filter((k) => map[k] === id).map(show).join(', ') || '없음'}</Btn></div>)}
        </section>)}
        <footer className="mt-6 text-center"><p className="brand-sign">© 2026 <b>StudioBalgum</b>. All rights reserved.</p><a href="/licenses.txt" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>오픈소스 라이선스</a></footer>
        <div className="mt-4"><Btn onClick={() => confirm('단축키를 기본값으로 되돌릴까요?') && store(DEFAULTS)}>기본값 복원</Btn></div>
      </div>
    </div>}
  </>;
}
const Btn = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => <button type="button" className="chip" onClick={onClick}>{children}</button>;
