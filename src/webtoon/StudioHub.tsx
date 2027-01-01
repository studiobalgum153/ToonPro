import { useEffect, useState, type PointerEvent } from 'react';
import { toast } from 'sonner';
import './dock.css';
import { FloatWindow } from './FloatWindow';
import { StyleVaultCard } from './StyleVault';
import { LoraTrainer } from './LoraTrainer';
import { Source } from './Engine';
import { Presets } from './studio';
import { Gated } from './engineGate';
import { useStudio } from './store';
import { quickStyle, useStyles } from './StylePresets';
import { bridged, connectBridge, rpc } from './bridge';

const TABS = ['🧠 내 그림체 AI 학습', '🧑‍🎤 캐릭터 · 의상', '✨ 펜선 · 채색 · 효과', '📁 작품 · 원고 폴더'];

/** 작업표시줄 손잡이: 끌어서 놓은 곳에서 가장 가까운 가장자리에 도킹 */
export function DockGrip() {
  const dock = (side: string) => { document.documentElement.dataset['dock'] = side; localStorage.setItem('tp.dock', side); };
  useEffect(() => { document.documentElement.dataset['dock'] = localStorage.getItem('tp.dock') ?? 'bottom'; }, []);
  const drop = (e: PointerEvent) => {
    const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
    const edges: [string, number][] = [['left', x], ['right', 1 - x], ['top', y], ['bottom', 1 - y]];
    dock(edges.sort((a, b) => a[1] - b[1])[0]![0]);
  };
  return <span className="tp-grip" title="끌어서 상·하·좌·우에 도킹 (더블클릭: 하단)" onDoubleClick={() => dock('bottom')}
    onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerUp={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (Math.hypot(e.clientX - r.x, e.clientY - r.y) > 60) drop(e); }}>⠿</span>;
}

export function StudioHub({ mode, stage }: { mode: string; stage: number }) {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const styles = useStyles();
  const safe = s.doc.title.replace(/[\\/:*?"<>|]/g, '_');
  const folders: [string, string][] = [['작품 폴더', `toonpro/${safe}`], ['스타일 · 에셋 폴더', `toonpro/${safe}/_에셋_라이브러리`], ['완성본 폴더', `toonpro/${safe}/${/^\d+$/.test(s.doc.episode) ? `${s.doc.episode}회` : s.doc.episode}/02_출력_원고`]];
  const openFolder = async (path: string) => {
    await connectBridge();
    try { if (!bridged()) throw new Error(); await rpc('fs:open', path); }
    catch { toast.error('폴더를 열려면 ToonPro Bridge를 실행해 주세요.'); }
  };
  return <>
    <button type="button" className="tp-studio-btn" onClick={() => setOpen(true)}>🎨 작가 통합 자료 · AI 화풍 스튜디오</button>
    <FloatWindow top={!(window as unknown as { tpGate?: unknown }).tpGate} open={open} title="작가 통합 자료 · AI 화풍 스튜디오" onClose={() => setOpen(false)} width={780} height={Math.min(760, Math.round(screen.availHeight * 0.85))}>
      {open && <div className="tp-hub space-y-3 text-sm [&_button]:rounded-md [&_button]:border [&_button]:px-2 [&_button]:py-1">
        <nav className="flex flex-wrap gap-1">{TABS.map((t, i) => <button key={t} aria-pressed={tab === i} className={tab === i ? 'border-primary font-bold' : 'opacity-70'} onClick={() => setTab(i)}>{t}</button>)}
          <button className="ml-auto" onClick={() => setOpen(false)}>✕ 닫기</button></nav>
        <div hidden={tab !== 0} className="space-y-2">
          <p className="rounded-lg border p-2">① 원고 폴더 선택 → ② 화풍 유형과 집중 포인트 입력 → ③ 학습 시작</p>
          <StyleVaultCard />
          <LoraTrainer onQuick={quickStyle} trained={styles.flatMap((x) => (x.lora ? [{ id: x.id, name: x.name, lora: x.lora }] : []))} />
        </div>
        <div hidden={tab !== 1}><Source work={s.doc.title} /></div>
        <div hidden={tab !== 2}><Presets mode={mode} stage={stage} /></div>
        <div hidden={tab !== 3} className="space-y-2">
          {folders.map(([name, path]) => <div key={name} className="flex items-center gap-2"><b className="w-36">{name}</b><code className="flex-1 break-all">내 문서/{path}</code><button onClick={() => void openFolder(path)}>탐색기에서 열기</button></div>)}
        </div>
      </div>}
    </FloatWindow>
  </>;
}
