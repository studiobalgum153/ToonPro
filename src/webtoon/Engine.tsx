// PC 프로그램 전용: 엔진 상태등, 초기 세팅, 작품 소스 창.
import { Gated, GateLock } from './engineGate';
import { useEffect, useState } from 'react';
import { engineOff } from './engineOff';
import { FloatWindow } from './FloatWindow';
import { EngineInstall } from './EngineInstall';
import { ExtraEngines } from './ExtraEngines';
import { InstallProgress, reconnectEngine, DONE_MESSAGE, type InstallProgressInfo } from './InstallProgress';
import { CastSlots } from './Cast';
import { GenerateButtons } from './Generate';
import { BridgeBanner, connectBridge } from './bridge';
import { webTp } from './comfy';
import { toast } from 'sonner';
import { groupFolder, images, pack, stem, type Entry, type Packed } from './sourceImport';

const tp = () => window.tp ?? webTp;
const mark = (k: string, v?: string) => { try { if (v) localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return null; } };

export type Status = 'connected' | 'preparing' | 'missing';
export type Kind = 'style' | 'characters' | 'outfits' | 'backgrounds';
export interface Meta { kind: Kind; name: string; note: string; stage?: string; owner?: string; from?: number; to?: number }
export interface Item extends Meta { id: string; thumbs: string[] }
export interface PcSpec { name: string; vram: number; ram: number; ok: boolean; tier: 'high' | 'mid' | 'none'; freeGB: number; installed: boolean }
const TIER = { high: '고사양: 전체 모델 + 빠른 실행', mid: '보급형: 메모리 절약(FP8) + 튕김 방지 실행', none: '로컬 생성 비권장: 온라인 AI 모드를 사용해 주세요' };
declare global {
  interface Window {
    tpProgress?(fn: (p: InstallProgressInfo) => void): () => void;
    tp?: {
      enable?: (id: string, on: boolean) => Promise<void>;
      diagnose?: () => Promise<{ installed: boolean; running: boolean; dir: string; log: string }>;
      status(): Promise<Status>; openEngine(): Promise<string>; connect(): Promise<string>;
      items(work: string): Promise<Item[]>; addItem(work: string, meta: Meta): Promise<Item[]>; importItems(work: string, entries: Packed[]): Promise<Item[]>; removeItem(work: string, id: string): Promise<Item[]>;
      install(options?: { forceLowVram: boolean }): Promise<void>; restart(): Promise<void>;
      profile(): Promise<PcSpec>;
      generate(q: { work: string; stage: string; label: string; text: string; cut: number; prompt: string; base: string; cast: string[]; clientId?: string; transform: import('./ruleAssembler').TransformParams }): Promise<{ url: string; skipped: string[]; warnings: string[] }>;
    };
  }
}


const KINDS: [Kind, string][] = [['style', '스타일'], ['characters', '캐릭터'], ['outfits', '의상·아이템'], ['backgrounds', '배경']];
const STAGES = ['전체', '콘티', '데생', '펜터치', '채색', '완성'];

export function Source({ work }: { work: string }) {
  const [kind, setKind] = useState<Kind>('style');
  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState({ name: '', note: '', stage: '전체', owner: '', from: 1, to: 5 });
  const [error, setError] = useState('');
  const run = (job: Promise<Item[]>) => job.then((list) => { setItems(list); setError(''); dispatchEvent(new Event('tp-sources')); }, (e) => setError(e.message));
  useEffect(() => { run(tp().items(work)); }, [work]);
  const [pending, setPending] = useState<File>();
  const [busy, setBusy] = useState(false);
  const base = (name: string): Meta => ({ kind, name, note: form.note, ...(kind === 'style' && { stage: form.stage }), ...(kind === 'outfits' && { owner: form.owner }), ...(kind === 'backgrounds' && { from: form.from, to: Math.max(form.from, form.to) }) });
  const register = async (entries: Entry[]) => {
    if (!entries.length) { setError('등록할 PNG/JPG 이미지가 없습니다.'); return; }
    setBusy(true);
    try {
      setItems(await tp().importItems(work, await pack(entries)));
      setError(''); setPending(undefined); setForm((f) => ({ ...f, name: '', note: '' }));
      dispatchEvent(new Event('tp-sources'));
      toast.success(`총 ${entries.length}개의 ${KINDS.find(([k]) => k === kind)![1]}(이미지 ${entries.reduce((n, x) => n + x.files.length, 0)}장)가 일괄 등록되었습니다.`);
    } catch (e) { setError(e instanceof Error ? e.message : '등록에 실패했습니다.'); }
    finally { setBusy(false); }
  };
  // 이름을 적었으면 한 묶음, 비웠으면 파일명으로 하나씩 등록합니다.
  const pickFiles = (files: File[]) => {
    const name = form.name.trim();
    if (!files.length) return;
    if (name) void register([{ meta: base(name), files }]);
    else if (files.length === 1) { setPending(files[0]); set({ name: stem(files[0]!.name) }); }
    else void register(files.map((f) => ({ meta: base(stem(f.name)), files: [f] })));
  };
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  return <section className="space-y-2 [&_button]:rounded-md [&_button]:border [&_button]:px-2 [&_button]:py-1 [&_input]:rounded-md [&_input]:border [&_select]:rounded-md [&_select]:border [&_textarea]:w-full [&_textarea]:rounded-md [&_textarea]:border">
    <nav>{KINDS.map(([k, label]) => <button key={k} className={k === kind ? 'font-bold border-primary' : ''} onClick={() => { setKind(k); setPending(undefined); }}>{label}</button>)}</nav>
    {kind === 'characters' && <CastSlots />}
    <input placeholder="이름" value={form.name} onChange={(e) => set({ name: e.target.value })} />
    <textarea placeholder={kind === 'characters' ? '특징 (머리, 눈, 체형, 말투)' : '설명'} value={form.note} onChange={(e) => set({ note: e.target.value })} />
    {kind === 'style' && <label>적용 단계 <select value={form.stage} onChange={(e) => set({ stage: e.target.value })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>}
    {kind === 'outfits' && <select aria-label="캐릭터" value={form.owner} onChange={(e) => set({ owner: e.target.value })}><option value="">공용</option>{items.filter((i) => i.kind === 'characters').map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>}
    {kind === 'backgrounds' && <label>적용 컷 <input type="number" min={1} value={form.from} onChange={(e) => set({ from: +e.target.value })} /> ~ <input type="number" min={1} value={form.to} onChange={(e) => set({ to: +e.target.value })} /></label>}
    <div className="flex flex-wrap gap-1">
      {[false, true].map((folder) => <label key={String(folder)} className="cursor-pointer rounded-md border px-2 py-1">
        {folder ? '📁 폴더 일괄 등록' : '이미지 골라 등록'}
        <input type="file" className="sr-only" disabled={busy} multiple accept="image/png,image/jpeg" {...(folder && { webkitdirectory: '' })}
          onChange={(e) => { const files = images(e.target.files); e.target.value = ''; setPending(undefined); if (folder) void register(groupFolder(files, base(''))); else pickFiles(files); }} />
      </label>)}
      {pending && <button disabled={busy || !form.name.trim()} onClick={() => void register([{ meta: base(form.name.trim()), files: [pending] }])}>‘{pending.name}’ 등록</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <ul>{items.filter((i) => i.kind === kind).map((i) => <li key={i.id}>
      <b>{i.name}</b> {i.stage} {i.from && `${i.from}~${i.to}컷`}
      <div>{i.thumbs.map((t, n) => <img key={n} src={t} alt={i.name} width={80} />)}</div>
      <small>{i.note}</small> <button onClick={() => run(tp().removeItem(work, i.id))}>삭제</button>
    </li>)}</ul>
  </section>;
}

// 설치 파일을 올린 공개 주소를 넣으면 웹 화면에 내려받기 버튼이 나타납니다.
const DOWNLOAD_URL = 'https://github.com/studiobalgum153/ToonPro/releases/latest/download/ToonPro-Setup.exe';

const LIGHT: Record<Status, string> = { connected: '🟢 로컬 엔진 연결됨', preparing: '🟡 엔진 준비 중', missing: '🔴 엔진 미설치' };

function WebSetup({ onCheck }: { onCheck: () => void }) {
  const btn = 'rounded-md border px-2 py-1 text-xs w-full block text-center';
  return <>
    <p><b>이미 설치한 PC</b>: C:\\ToonPro\\engine의 run_nvidia_gpu.bat을 켠 뒤 아래 버튼을 누르세요. 브라우저가 “로컬 네트워크 접근”을 물으면 <b>허용</b>해 주세요.</p>
    <p>연결이 안 되면 run_nvidia_gpu.bat을 메모장으로 열어 main.py 줄 끝에 한 칸 띄고 아래 문구를 붙여넣은 뒤, 저장하고 다시 켜 주세요.</p>
    <code className="block select-all break-all rounded border p-1">--enable-cors-header {location.origin}</code>
    <button className={btn} onClick={onCheck}>연결 다시 확인</button>
    <p><b>처음 설치하는 PC</b>: 브라우저는 PC 사양을 읽거나 파일을 설치할 수 없습니다. PC 프로그램의 설치 도우미로 설치해 주세요.</p>
    {DOWNLOAD_URL ? <a className={btn} href={DOWNLOAD_URL}>⬇ PC 프로그램 내려받기</a> : <p>설치 파일 주소가 아직 등록되지 않았습니다. 제작자에게 설치 파일을 요청해 주세요.</p>}
  </>;
}

export function EngineBar({ work, stage }: { work: string; stage: number }) {
  const [desktop, setDesktop] = useState(false);
  const [status, setStatus] = useState<Status>('preparing');
  const [panel, setPanel] = useState<'' | 'setup' | 'source'>('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<InstallProgressInfo>();
  const [installing, setInstalling] = useState(false);
  const [finished, setFinished] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  // 연결 도우미는 나중에 연결되므로, 연결된 뒤에 진행 상황을 다시 구독합니다.
  useEffect(() => window.tpProgress?.(setProgress), [desktop]);
  useEffect(() => { const on = () => setPanel('setup'); addEventListener('tp-engine-setup', on); return () => removeEventListener('tp-engine-setup', on); }, []);
  const [spec, setSpec] = useState<PcSpec>();
  useEffect(() => { if (panel === 'setup') window.tp?.profile().then(setSpec); }, [panel]);
  const install = (forceLowVram: boolean) => {
    setError(''); setFinished(false); setProgress(undefined); setInstalling(true);
    window.tp!.install({ forceLowVram }).then(() => {
      // 설치가 끝나면 안내를 띄우고 엔진에 자동으로 다시 연결합니다.
      setFinished(true); setReconnecting(true); toast.success(DONE_MESSAGE);
      return reconnectEngine(check).finally(() => setReconnecting(false));
    }, (e) => setError(e.message)).finally(() => setInstalling(false));
  };
  const check = async () => (await connectBridge(), setDesktop(!!window.tp), engineOff('image') ? Promise.resolve().then((): Status => { setStatus('missing'); return 'preparing'; }) : tp().status().then((s) => { setStatus(s); if (s === 'connected') mark('toonpro.engine.ok', '1'); return s; }));
  useEffect(() => {
    setDesktop(!!window.tp);
    // 한 번도 연결된 적 없는 PC에서만 도우미를 자동으로 한 번 띄웁니다.
    check().then((s) => { if (s === 'missing' && !mark('toonpro.engine.ok') && !mark('toonpro.setup.seen')) { mark('toonpro.setup.seen', '1'); setPanel('setup'); } });
    const t = setInterval(check, 5000);
    return () => clearInterval(t);
  }, []);
  const btn = 'rounded-md border px-2 py-1 text-xs';
  return <>
    <button className={btn} title={desktop ? "엔진 폴더 열기" : "연결 상태 확인"} onClick={() => (desktop ? window.tp!.openEngine() : check())}>{!desktop && status === 'missing' ? '🔴 엔진 연결 안 됨' : LIGHT[status]}</button>
    <button className={btn} title="제작자 관제실 (Ctrl+Shift+K)" onClick={() => dispatchEvent(new Event('tp-admin-open'))}>🔐 관리자</button>
    <button className={btn} title="엔진 설치 도우미" onClick={() => setPanel('setup')}>🛠 엔진 설치 도우미</button>
    <button className={btn} onClick={() => setPanel('source')}>작품 소스</button>
    {status === 'connected' && <Gated id="image"><GenerateButtons stage={stage} /></Gated>}
    <FloatWindow top={panel === 'setup'} open={!!panel} title={panel === 'source' ? `작품 소스 · ${work}` : '엔진 설치 도우미'} onClose={() => setPanel('')} width={560} height={680}>
      {panel && <div className="space-y-3 p-4 text-sm [&_input]:bg-transparent [&_textarea]:bg-transparent">
        <div className="flex justify-between"><b>{panel === 'setup' ? '엔진 설치 도우미' : `작품 소스 · ${work}`}</b><button onClick={() => setPanel('')}>✕ 닫기</button></div>
        {panel === 'setup' && <BridgeBanner />}
        {panel === 'setup' && <GateLock />}
        {panel === 'setup' && !desktop ? <WebSetup onCheck={check} /> : panel === 'setup' ? <>
          <p>지금 상태: {LIGHT[status]}</p>
          {spec && <p>{spec.ok ? '✅' : '⚠️'} 내 PC: {spec.name || 'NVIDIA 그래픽카드 없음'} · 그래픽 메모리 {spec.vram}GB · RAM {spec.ram}GB</p>}
          {spec && <p><b>{TIER[spec.tier]}</b><br />남은 저장 공간 {spec.freeGB}GB{!spec.installed && spec.freeGB < 30 ? ' — 30GB 이상이 필요합니다.' : ''}</p>}
          <EngineInstall spec={spec} installing={installing} onInstall={install} />
          <ExtraEngines />
          <p className="text-xs">그림·글 엔진과 모델을 받습니다(20GB 이상). 저장 공간 40GB 이상, NVIDIA 그래픽카드가 필요합니다. 설치를 누르면 각 배포처의 사용 조건을 확인한 것으로 진행합니다.</p>
          <InstallProgress progress={progress} installing={installing} finished={finished} reconnecting={reconnecting} connected={status === 'connected'} />
          <button className={btn + ' w-full'} disabled={installing} onClick={() => { setError(''); window.tp!.connect().then(check, (e) => setError(e.message)); }}>② 기존 폴더 직접 연결</button>
          {error && <p role="alert">{error}</p>}
        </> : <Source work={work} />}
      </div>}
    </FloatWindow>
  </>;
}
