// 콘텐츠 모드·프리셋 설정: localStorage + toonpro/config 로컬 파일
import { useSyncExternalStore } from 'react';
import { rpc, writeLocal } from './bridge';

export function store<T>(key: string, base: T, onChange?: (v: T) => void) {
  let value = base, found = false;
  try { const raw = localStorage.getItem(key); if (raw) { value = JSON.parse(raw); found = true; } } catch { /* 저장 불가 */ }
  const subs = new Set<() => void>(), path = `toonpro/config/${key}.json`;
  const apply = (v: T) => { value = v; onChange?.(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장 불가 */ } subs.forEach((f) => f()); };
  onChange?.(value);
  // 브라우저 저장소가 비었으면 PC의 설정 파일에서 되살립니다.
  if (!found) void rpc('fs:read', path).then((r) => apply(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.$b), (c) => c.charCodeAt(0))))), () => {});
  return {
    get: () => value,
    set: (v: T) => { apply(v); void writeLocal(path, JSON.stringify(v)).catch(() => {}); },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => value, () => value),
  };
}
export type Meta = Record<string, { hidden?: boolean; scope?: string }>;
export const presetLists = store<Record<string, string[]>>('tp.presets', {});
export const presetMeta = store<Meta>('tp.presetMeta', {});
export const setMeta = (id: string, patch: Meta[string]) => presetMeta.set({ ...presetMeta.get(), [id]: { ...presetMeta.get()[id], ...patch } });
/** scope: all | mode:<콘텐츠> | work:<작품> */
export const inScope = (scope: string, mode: string, work: string) => scope === 'all' || scope === `mode:${mode}` || scope === `work:${work}`;
