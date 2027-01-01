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

/** 36자리(8-4-4-4-12, 대문자) 기기 ID로 맞춥니다. 하이픈 없는 32자리도 받고, 그 밖에는 ''입니다. */
export function normalizeMachineId(raw: unknown): string {
  const hex = typeof raw === 'string' ? raw.replace(/[\s-]/g, '').toUpperCase() : '';
  return /^[0-9A-F]{32}$/.test(hex) ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-') : '';
}
const read = (key: string) => { try { return normalizeMachineId(localStorage.getItem(key)); } catch { return ''; } };
const keep = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* 저장 불가 */ } };
let webId = '';

/** PC 프로그램·Bridge의 실제 기기 ID. 읽지 못하면 저장해 둔 값, 그것도 없으면 웹 임시 번호(temporary)를 돌려줍니다. */
export async function machineId(): Promise<{ id: string; temporary: boolean }> {
  const desktop = (window as unknown as { tpDevice?: () => Promise<string> }).tpDevice;
  try {
    const raw = await Promise.race([
      desktop ? desktop() : rpc('deviceId'),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 2000)),
    ]);
    const id = normalizeMachineId(raw);
    if (id) { keep('tp.machineId', id); return { id, temporary: false }; }
  } catch { /* Bridge 꺼짐·구버전 */ }
  const real = read('tp.machineId');
  if (real) return { id: real, temporary: false };
  webId = read('tp.machineId.web') || webId || normalizeMachineId(crypto.randomUUID());
  keep('tp.machineId.web', webId);
  return { id: webId, temporary: true };
}
