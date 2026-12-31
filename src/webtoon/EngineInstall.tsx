import type { PcSpec } from './Engine';

export function EngineInstall({ spec, installing, onInstall }: {
  spec: PcSpec | undefined; installing: boolean; onInstall: (force: boolean) => void;
}) {
  const blocked = installing || !spec || (!spec.installed && spec.freeGB < 30);
  const cls = 'rounded-md border px-2 py-1 text-xs w-full';
  return <>
    <button className={cls} disabled={blocked || !spec?.ok} onClick={() => onInstall(false)}>① 원클릭 자동 설치 시작 (권장)</button>
    {spec && !spec.ok && <>
      <p className="text-xs">그래픽 메모리가 부족하면 생성이 느려지거나 실패할 수 있습니다. 경고를 무시하고 설치를 진행할 수 있습니다.</p>
      <button className={cls} disabled={blocked} onClick={() => onInstall(true)}>무시하고 자동 설치</button>
    </>}
  </>;
}