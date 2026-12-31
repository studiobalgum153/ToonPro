// 엔진 설치 도우미의 실시간 진행 상황: 단계명, 전체 게이지, 받은 용량과 속도, 완료 안내.
export interface InstallProgressInfo {
  message: string; percent: number;
  step?: number; steps?: number; item?: string; itemPercent?: number;
  received?: number; total?: number; speed?: number; done?: boolean;
}
export const DONE_MESSAGE = '모든 엔진 설치가 완료되었습니다!';

export function formatBytes(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)}GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)}MB`;
  return `${Math.max(0, Math.round(bytes / 1e3))}KB`;
}

/** 설치 직후 엔진이 켜질 때까지 연결을 다시 확인합니다. */
export async function reconnectEngine(check: () => Promise<string>, tries = 30, waitMs = 2000) {
  for (let i = 0; i < tries; i++) {
    if ((await check().catch(() => '')) === 'connected') return true;
    if (i < tries - 1) await new Promise((r) => setTimeout(r, waitMs));
  }
  return false;
}

export function InstallProgress({ progress, installing, finished, reconnecting, connected }: {
  progress: InstallProgressInfo | undefined; installing: boolean; finished: boolean; reconnecting: boolean; connected: boolean;
}) {
  if (finished) return <div role="status" className="space-y-2 rounded-lg border p-3">
    <p className="font-bold">✅ {DONE_MESSAGE}</p>
    <Gauge percent={100} />
    <p className="text-xs">{connected ? '🟢 엔진에 다시 연결되었습니다. 바로 사용할 수 있습니다.' : reconnecting ? '엔진에 자동으로 다시 연결하는 중입니다...' : '엔진이 아직 켜지는 중입니다. 잠시 뒤 자동으로 연결됩니다.'}</p>
  </div>;
  // 다른 창에서 시작한 설치도 보이도록, 진행 중인 정보가 오면 표시합니다.
  if (!installing && (!progress || progress.done !== false)) return null;
  const p = progress ?? { message: '설치 준비 중...', percent: 0 };
  const percent = Math.max(0, Math.min(100, Math.round(p.percent)));
  const size = p.total ? `${formatBytes(p.received ?? 0)} / ${formatBytes(p.total)}` : '';
  const speed = p.speed ? `${formatBytes(p.speed)}/s` : '';
  return <div role="status" className="space-y-2 rounded-lg border p-3">
    <div className="flex items-baseline justify-between gap-2 font-bold"><span>{p.message}</span><span>{percent}%</span></div>
    <Gauge percent={percent} />
    {p.item !== undefined && <p className="text-xs">{[`${p.item} ${p.itemPercent ?? 0}%`, size, speed].filter(Boolean).join(' · ')}</p>}
    <p className="text-xs">창을 닫아도 설치는 계속됩니다. 끊기면 설치를 다시 눌러 이어받을 수 있습니다.</p>
  </div>;
}

function Gauge({ percent }: { percent: number }) {
  return <div role="progressbar" aria-label="전체 설치 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-3 w-full overflow-hidden rounded-full border bg-muted">
    <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
  </div>;
}
