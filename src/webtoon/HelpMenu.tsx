// [ToonPro 정보 및 라이선스]: 시작 메뉴의 단일 항목과 화면 중앙 모달
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { useStudio } from './store';
import { rpc } from './bridge';
import { machineId } from './configStore';

const WEB_VERSION = '3.2';
const RELEASE = 'https://api.github.com/repos/studiobalgum153/ToonPro/releases/latest';
const MANUAL: [string, string[]][] = [
  ['기본 워크플로우', ['상단 진행 단계를 왼쪽부터 따라갑니다: 스토리 → 콘티 → 데생 → 펜터치 → 채색 → 마감.', '우측 [현재창 세팅]에서 지금 단계를, [다음단계 세팅]에서 이어질 단계를 정합니다.', '📂 불러오기로 작업 파일과 이미지를 열고, 📁 폴더에 저장으로 보관합니다.']],
  ['엔진 · 화풍 등록', ['상단 🛠 엔진 설치 도우미에서 글·그림 엔진을 설치하거나 연결합니다. 웹에서는 ToonPro Bridge가 필요합니다.', '우측 스타일 변환의 샘플 카드를 눌러 완성원고를 넣으면 화풍 기준이 등록됩니다.', 'LoRA 학습은 [+ 새 프리셋]의 화풍 정밀 학습 탭에서 시작합니다. 잠긴 엔진은 제작자의 6자리 코드가 필요합니다.']],
  ['주요 단축키', ['Ctrl+Shift+K: 제작자 관제실 (설치 프로그램)', '그 밖의 단축키는 [환경설정 · 단축키]에서 확인하고 바꿀 수 있습니다.']],
];
const ping = (url: string) => fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
const card = 'space-y-2 rounded-lg border bg-background p-3';

export function HelpMenu() {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<{ id: string; temporary: boolean }>();
  const [bridge, setBridge] = useState('확인 중');
  const [latest, setLatest] = useState('');
  const [engines, setEngines] = useState<[string, boolean][]>();
  const [manual, setManual] = useState(-1);

  const refresh = () => {
    void machineId().then(setDevice);
    void rpc('version').then((v: string) => setBridge(v), () => setBridge('연결 안 됨'));
    void Promise.all([ping('http://127.0.0.1:11434/api/version'), ping('http://127.0.0.1:8188/system_stats')])
      .then(([text, image]) => setEngines([['글 엔진 (Ollama)', text], ['그림 엔진 (ComfyUI)', image]]));
  };
  const show = () => { setOpen(true); setLatest(''); setManual(-1); refresh(); };
  const check = async () => {
    refresh(); setLatest('확인 중…');
    try {
      const r = await fetch(RELEASE, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error();
      setLatest(`최신 배포: ${(await r.json()).tag_name}`);
    } catch { setLatest('최신 배포 정보를 가져오지 못했습니다.'); }
  };
  const copy = async () => {
    if (!device) return;
    try {
      await navigator.clipboard.writeText(device.id);
      toast.success(device.temporary ? '웹 임시 번호를 복사했습니다. 정품 등록에는 Bridge를 켠 뒤 다시 복사해 주세요.' : '기기 고유번호를 복사했습니다.');
    } catch { toast.error('복사하지 못했습니다. 번호를 직접 선택해 주세요.'); }
  };
  const sync = async () => { await s.saveNow(); location.reload(); };

  return <>
    <button type="button" onClick={show}>ℹ️ ToonPro 정보 및 라이선스</button>
    {open && createPortal(<div className="fixed inset-0 grid place-items-center bg-black/60 p-4" style={{ zIndex: 2147483000 }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-label="ToonPro 정보 및 라이선스" className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-auto rounded-2xl border bg-card p-5 text-sm text-foreground shadow-2xl">
        <header className="flex items-start justify-between">
          <div><b className="text-2xl">Toon<em className="not-italic" style={{ color: 'var(--accent-color)' }}>Pro</em></b><p>웹 {WEB_VERSION} · Bridge {bridge}</p></div>
          <button type="button" autoFocus aria-label="닫기" onClick={() => setOpen(false)}>✕</button>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="tp-chip" onClick={() => void check()}>🔄 최신 버전 확인</button>
          <button type="button" className="tp-chip" onClick={() => void sync()}>저장 후 새로고침</button>
          <span role="status">{latest}</span>
        </div>
        <section className={card}>
          <b>내 컴퓨터 고유번호{device?.temporary && ' (웹 임시)'}</b>
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 select-all break-all rounded-md border p-2 font-mono">{device?.id ?? '읽는 중…'}</code><button type="button" className="tp-chip" disabled={!device} onClick={() => void copy()}>📋 복사</button></div>
        </section>
        <section className={card}>
          <b>라이선스 및 연결 상태</b>
          <p>이 화면에는 정품 인증 조회 기능이 아직 연결되어 있지 않습니다.</p>
          {engines ? engines.map(([name, on]) => <p key={name}>{on ? '🟢' : '⚪'} {name} {on ? '연결됨' : '연결 안 됨'}</p>) : <p>엔진 확인 중…</p>}
        </section>
        <div className="flex flex-wrap gap-1">{MANUAL.map(([t], i) => <button type="button" key={t} className={'tp-chip ' + (manual === i ? 'on' : '')} onClick={() => setManual(manual === i ? -1 : i)}>📖 {t}</button>)}</div>
        {manual >= 0 && <ul className="list-disc space-y-1 pl-5">{MANUAL[manual]![1].map((l) => <li key={l}>{l}</li>)}</ul>}
        <small className="block">© {new Date().getFullYear()} ToonPro. Ollama, ComfyUI 등 연동 엔진과 모델은 각 제작자의 라이선스를 따릅니다. <a href="/licenses.txt" target="_blank" rel="noreferrer" className="underline">오픈소스 라이선스</a></small>
      </div>
    </div>, document.querySelector('.tp-shell') ?? document.body)}
  </>;
}
