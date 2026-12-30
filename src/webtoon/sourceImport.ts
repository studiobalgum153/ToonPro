import type { Meta } from './Engine';

export interface Entry { meta: Meta; files: File[] }
export const stem = (name: string) => name.replace(/\.[^.]+$/, '').normalize('NFC');
export const images = (list: FileList | null) => [...(list ?? [])]
  .filter((f) => /\.(png|jpe?g)$/i.test(f.name))
  .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'ko', { numeric: true }));

/** 하위 폴더는 폴더명으로 한 묶음, 바로 아래 이미지는 파일마다 하나씩 만듭니다. */
export function groupFolder(files: File[], base: Meta): Entry[] {
  const groups = new Map<string, Entry>();
  for (const f of files) {
    const parts = f.webkitRelativePath.split('/');
    const sub = parts.length > 2;
    const name = sub ? parts[1]!.normalize('NFC') : stem(f.name);
    const key = sub ? `dir:${name}` : `file:${f.name}`;
    const g = groups.get(key) ?? { meta: { ...base, name }, files: [] };
    g.files.push(f);
    groups.set(key, g);
  }
  return [...groups.values()];
}

export interface Packed { meta: Meta; files: { name: string; data: Uint8Array }[] }
/** File은 PC 프로그램으로 그대로 넘길 수 없어 바이트로 바꿉니다. */
export const pack = (entries: Entry[]): Promise<Packed[]> => Promise.all(entries.map(async (e) => ({
  meta: e.meta, files: await Promise.all(e.files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))),
})));
