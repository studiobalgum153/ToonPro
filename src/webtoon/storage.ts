// 자동 저장: 원고는 이 PC의 브라우저 저장소(IndexedDB)에만 둡니다.
import type { Doc } from "./types";

const DB = "project-webtoon";
const META = "meta";
const LAYERS = "layers";

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(META);
      req.result.createObjectStore(LAYERS);
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error ?? new Error("저장소를 열 수 없습니다."));
  });
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((ok, no) => {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        t.oncomplete = () => { db.close(); ok(req ? req.result : undefined); };
        t.onerror = () => { db.close(); no(t.error ?? new Error("저장 실패")); };
        t.onabort = () => { db.close(); no(t.error ?? new Error("저장 실패")); };
      }),
  );
}

export interface SavedDoc { doc: Doc; savedAt: number }

export const loadDoc = () => tx<SavedDoc>(META, "readonly", (s) => s.get("doc") as IDBRequest<SavedDoc>);
export const saveDoc = (doc: Doc) => tx(META, "readwrite", (s) => { s.put({ doc, savedAt: Date.now() }, "doc"); });
export const loadMeta = <T,>(key: string) => tx<T>(META, "readonly", (s) => s.get(key) as IDBRequest<T>);
export const saveMeta = (key: string, value: unknown) =>
  tx(META, "readwrite", (s) => { if (value === null) s.delete(key); else s.put(value, key); });

export const loadLayerKeys = () =>
  tx<IDBValidKey[]>(LAYERS, "readonly", (s) => s.getAllKeys()).then((k) => (k ?? []).map(String));
export const loadLayer = (id: string) => tx<Blob>(LAYERS, "readonly", (s) => s.get(id) as IDBRequest<Blob>);

export function saveLayers(put: [string, Blob][], remove: string[]) {
  if (!put.length && !remove.length) return Promise.resolve(undefined);
  return tx(LAYERS, "readwrite", (s) => {
    for (const [id, blob] of put) s.put(blob, id);
    for (const id of remove) s.delete(id);
  });
}

export const clearAll = () =>
  Promise.all([tx(META, "readwrite", (s) => { s.delete("doc"); }), tx(LAYERS, "readwrite", (s) => { s.clear(); })]);

/** 원고 정보와 레이어를 한 번에 저장: 둘 중 하나라도 실패하면 모두 취소합니다. */
export async function saveProject(doc: Doc, put: [string, Blob][], remove: string[]) {
  const db = await open();
  return new Promise<void>((ok, no) => {
    const t = db.transaction([META, LAYERS], "readwrite");
    t.objectStore(META).put({ doc, savedAt: Date.now() }, "doc");
    const store = t.objectStore(LAYERS);
    for (const [id, blob] of put) store.put(blob, id);
    for (const id of remove) store.delete(id);
    t.oncomplete = () => { db.close(); ok(); };
    t.onabort = () => { db.close(); no(t.error ?? new Error("저장 실패")); };
    t.onerror = () => { db.close(); no(t.error ?? new Error("저장 실패")); };
  });
}
