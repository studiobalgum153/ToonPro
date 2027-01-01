import { useState } from 'react';
import { toast } from 'sonner';
import { FloatWindow } from './FloatWindow';
import { useStudio } from './store';
import { rpc } from './bridge';

const WEB_VERSION = '3.2';
const MANUAL: [string, string[]][] = [
  ['기본 워크플로우', ['상단 진행 단계를 왼쪽부터 따라갑니다: 스토리 → 콘티 → 데생 → 펜터치 → 채색 → 마감.', '우측 [현재창 세팅]에서 지금 단계를, [다음단계 세팅]에서 이어질 단계를 정합니다.', '📂 불러오기로 작업 파일과 이미지를 열고, 📁 폴더에 저장으로 보관합니다.']],
  ['엔진 · 화풍 등록', ['상단 🛠 엔진 설치 도우미에서 글·그림 엔진을 설치하거나 연결합니다. 웹에서는 ToonPro Bridge가 필요합니다.', '우측 스타일 변환의 샘플 카드를 눌러 완성원고를 넣으면 화풍 기준이 등록됩니다.', 'LoRA 학습은 [+ 새 프리셋]의 화풍 정밀 학습 탭에서 시작합니다. 잠긴 엔진은 제작자의 6자리 코드가 필요합니다.']],
  ['주요 단축키', ['Ctrl+Shift+K: 제작자 관제실 (설치 프로그램)', '그 밖의 단축키는 [작업 환경 · 단축키] 메뉴에서 확인하고 바꿀 수 있습니다.']],
];

async function deviceId() {
  const hw: string | null = await rpc('deviceId').catch(() => null);
  const saved = localStorage.getItem('tp.deviceId');
  if (!hw && saved) return saved;
  const seed = hw ?? [navigator.userAgent, navigator.language, screen.width, screen.height, crypto.randomUUID()].join('|');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed)));
  const hex = [...hash.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const id = `TP-${hex.slice(0, 4)}-${hex.slice(4)}`;
  localStorage.setItem('tp.deviceId', id);
  return id;
}

export function HelpMenu() {
  const s = useStudio();
  const [view, setView] = useState<'' | 'manual' | 'about'>('');
  const [tab, setTab] = useState(0);
  const [id, setId] = useState('');
  const [ver, setVer] = useState('');
  const copy = async () => {
    const v = await deviceId(); setId(v);
    try { await navigator.clipboard.writeText(v); toast.success('기기 고유번호가 복사되었습니다. 제작자에게 전달해 주세요.'); }
    catch { toast.error('복사하지 못했습니다. 표시된 번호를 직접 적어 주세요.'); }
  };
  const check = async () => {
    const b: string = await rpc('version').catch(() => '연결 안 됨 또는 구버전');
    setVer(`웹 ${WEB_VERSION} · Bridge ${b}`);
  };
  const sync = async () => { await s.saveNow(); location.reload(); };
  return <details className="tp-acc"><summary>ℹ️ 도움말 · 프로그램 정보</summary><div className="tp-acc-body">
    <button onClick={() => setView('manual')}>📖 사용 설명서</button>
    <button onClick={() => void copy()}>🔑 내 컴퓨터 고유번호{id && `: ${id}`}</button>
    <button onClick={() => void check()}>🔄 최신 버전 확인</button>
    {ver && <><small>{ver}</small><button onClick={() => void sync()}>저장 후 새로고침</button></>}
    <button onClick={() => setView('about')}>ℹ️ ToonPro 정보 및 라이선스</button>
    <FloatWindow top open={!!view} title={view === 'about' ? 'ToonPro 정보' : '사용 설명서'} onClose={() => setView('')} width={520} height={480}>
      {view && <div className="space-y-2 p-4 text-sm">
        <button className="float-right" aria-label="닫기" onClick={() => setView('')}>✕</button>
        {view === 'manual' ? <>
          <nav className="flex gap-1">{MANUAL.map(([t], i) => <button key={t} className={'tp-chip ' + (tab === i ? 'on' : '')} onClick={() => setTab(i)}>{t}</button>)}</nav>
          <ul className="list-disc space-y-1 pl-5">{MANUAL[tab]![1].map((l) => <li key={l}>{l}</li>)}</ul>
        </> : <>
          <b>ToonPro Studio · v{WEB_VERSION}</b>
          <p>© {new Date().getFullYear()} ToonPro. All rights reserved.</p>
          <p>Ollama, ComfyUI 등 연동하는 오픈소스 AI 엔진과 모델은 각 제작자의 소유이며, 각자의 라이선스 조건을 따릅니다. 상업적으로 쓰기 전에 해당 라이선스를 확인해 주세요.</p>
        </>}
      </div>}
    </FloatWindow>
  </div></details>;
}
