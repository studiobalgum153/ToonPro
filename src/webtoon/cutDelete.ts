import { toast } from 'sonner';
import type { useStudio } from './store';
import { makeScene } from './types';

/** 확인한 뒤 컷을 지웁니다. 장면의 마지막 컷이면 빈 컷 하나를 남깁니다. */
export function deleteCut(s: ReturnType<typeof useStudio>, cutId: string) {
  const scene = s.doc.scenes.find((x) => x.cuts.some((c) => c.id === cutId));
  if (!scene) return;
  const at = scene.cuts.findIndex((c) => c.id === cutId);
  const rest = scene.cuts.filter((c) => c.id !== cutId);
  const cuts = rest.length ? rest : makeScene(scene.name, 1).cuts;
  const name = scene.cuts[at]!.name;
  if (!confirm(`‘${name}’을(를) 정말 지울까요?`)) return;
  s.updateDoc('컷 삭제', (d) => ({ ...d, scenes: d.scenes.map((x) => (x.id === scene.id ? { ...x, cuts } : x)) }));
  if (s.cut?.id === cutId) s.selectCut(cuts[Math.min(at, cuts.length - 1)]!.id);
  toast(`‘${name}’을(를) 지웠습니다.`, { action: { label: '실행 취소', onClick: () => void s.undo() } });
}
