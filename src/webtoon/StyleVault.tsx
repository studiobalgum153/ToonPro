import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { loadMeta, saveMeta } from './storage';
import { addLayer } from './effects';
import { useStudio } from './store';

const STAGES = ['콘티', '데생', '펜선', '채색', '완성원고'] as const;
type Item = { id: string; stage: number; scene: string; name: string; blob: Blob };
type Profile = { id: string; name: string; rep?: string; items: Item[]; lines?: string };
type Vault = { active: string; profiles: Profile[] };

let vault: Vault = { active: 'base', profiles: [{ id: 'base', name: '내 기본 그림체', items: [] }, { id: 'geki', name: '극화풍 단편체', items: [] }] };
let loading: Promise<boolean> | null = null;
let error = '';
let version = 0;
const subs = new Set<() => void>();
const emit = () => { version++; subs.forEach((f) => f()); };
const load = () => (loading ??= loadMeta<Vault>('styleVault')
  .then((v) => { if (v?.profiles?.length) vault = v; emit(); return true; })
  .catch(() => { error = '저장된 샘플을 읽지 못했습니다. 새로고침해 주세요.'; emit(); return false; }));
// 불러오기가 끝난 뒤에만 저장해 기존 데이터를 덮어쓰지 않는다
async function update(fn: (v: Vault) => Vault) {
  if (!(await load())) return;
  vault = fn(vault); emit();
  try { await saveMeta('styleVault', vault); error = ''; } catch { error = '저장 실패: 브라우저 저장 공간을 확인하세요.'; }
  emit();
}
const editProfile = (id: string, fn: (p: Profile) => Profile) =>
  update((v) => ({ ...v, profiles: v.profiles.map((p) => (p.id === id ? fn(p) : p)) }));
function useVault() {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => 0);
  useEffect(() => { void load(); }, []);
  const profile = vault.profiles.find((p) => p.id === vault.active) ?? vault.profiles[0]!;
  return { vault, profile, error };
}

const urls = new WeakMap<Blob, string>();
const url = (b: Blob) => urls.get(b) ?? (urls.set(b, URL.createObjectURL(b)), urls.get(b)!);

// 파일명 우선, 없으면 상위 폴더명으로 단계를 판별
const KEYS = [/콘티|conti/i, /데생|뎃생|sketch|draft/i, /펜선|선화|line|ink/i, /채색|컬러|color/i, /완성|원고|final/i];
const stageOf = (f: File) => {
  for (const s of [f.name, f.webkitRelativePath.split('/').slice(-2, -1)[0] ?? '']) {
    const i = KEYS.findIndex((k) => k.test(s));
    if (i >= 0) return i;
  }
  return -1;
};
const sceneOf = (name: string) => String(Number(name.replace(/\.\w+$/, '').match(/\d+(?!.*\d)/)?.[0] ?? 0));
const images = (l: FileList | null) => Array.from(l ?? []).filter((f) => f.type.startsWith('image/'));
const toItem = (f: File, stage: number): Item => ({ id: crypto.randomUUID(), stage, scene: sceneOf(f.name), name: f.name, blob: f });
// 완성원고에서 펜선·데생·콘티 참고본을 근사 추출 (실제 작가 원본이 아님)
async function derive(src: Item): Promise<Item[]> {
  const img = await createImageBitmap(src.blob);
  const make = async (stage: number, width: number, color?: [number, number, number]) => {
    const w = Math.min(width, img.width), h = Math.round((img.height * w) / img.width);
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
    g.filter = 'grayscale(1)'; g.drawImage(img, 0, 0, w, h);
    const sharp = g.getImageData(0, 0, w, h);
    g.filter = 'grayscale(1) blur(3px)'; g.drawImage(img, 0, 0, w, h);
    const soft = g.getImageData(0, 0, w, h).data, d = sharp.data;
    for (let i = 0; i < d.length; i += 4) {
      const line = d[i]! < 60 || soft[i]! - d[i]! > 10;
      [d[i], d[i + 1], d[i + 2]] = line ? color ?? [20, 20, 20] : [255, 255, 255];
      d[i + 3] = 255;
    }
    g.filter = 'none'; g.putImageData(sharp, 0, 0);
    return { ...src, id: crypto.randomUUID(), stage, name: `자동 · ${src.name}`, blob: await c.convertToBlob({ type: 'image/png' }) };
  };
  const made = [await make(0, 360, [90, 90, 90]), await make(1, 900, [90, 130, 200]), await make(2, 1600), { ...src, id: crypto.randomUUID(), stage: 3, name: `자동 · ${src.name}` }];
  img.close();
  return made;
}
const isAuto = (i: Item) => i.name.startsWith('자동 · ');
const same = (a: Item, b: Item) => a.scene === b.scene && a.stage === b.stage;

// 설치된 Ollama 비전 모델로 원고 속 대사를 읽어 말투 샘플에 누적
async function readLines(pid: string, blob: Blob) {
  const base = 'http://127.0.0.1:11434/api';
  const { models } = await (await fetch(`${base}/tags`)).json();
  const model = models.find((m: { name: string }) => /llava|vision|vl\b|vl:|gemma3/i.test(m.name))?.name;
  if (!model) throw new Error('비전 모델이 없습니다. ollama pull qwen2.5vl 후 다시 시도하세요.');
  const image = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok((r.result as string).split(',')[1]!); r.readAsDataURL(blob); });
  const res = await fetch(`${base}/generate`, { method: 'POST', body: JSON.stringify({ model, images: [image], stream: false, keep_alive: 0, prompt: '이 만화 원고의 말풍선 대사를 한 줄에 하나씩 그대로 옮겨 적어라. 설명은 쓰지 마라. 대사가 없으면 아무것도 쓰지 마라.' }) });
  if (!res.ok) throw new Error('대사를 읽지 못했습니다.');
  const text = String((await res.json()).response ?? '').trim();
  if (text) await editProfile(pid, (p) => ({ ...p, lines: [p.lines, text].filter(Boolean).join('\n').slice(-2000) }));
}

async function add(pid: string, items: Item[]) {
  if (!items.length || !(await load())) return;
  let next = Math.max(0, ...(vault.profiles.find((p) => p.id === pid)?.items.map((i) => +i.scene) ?? []), ...items.map((i) => +i.scene));
  items = items.map((i) => (i.stage === 4 && i.scene === '0' ? { ...i, scene: String(++next) } : i));
  await editProfile(pid, (p) => ({ ...p, items: [...p.items.filter((o) => !(isAuto(o) && items.some((i) => same(i, o)))), ...items] }));
  for (const src of items.filter((i) => i.stage === 4)) {
    try {
      const made = await derive(src);
      await editProfile(pid, (p) => ({ ...p, items: [...p.items, ...made.filter((m) => !p.items.some((o) => same(o, m)))] }));
    } catch { error = `${src.name}: 단계 추출에 실패했습니다.`; emit(); }
    await readLines(pid, src.blob).catch(() => {});
  }
}

// 대사 생성 프롬프트에 덧붙일 말투 기준
export async function dialogueStyle() {
  await load();
  const lines = vault.profiles.find((p) => p.id === vault.active)?.lines?.trim();
  return lines ? `\n\n[작가 말투 참고: 어투와 길이만 따르고 내용은 베끼지 말 것]\n${lines}` : '';
}
const repOf = (p: Profile) => {
  const list = p.items.filter((i) => i.scene === p.rep);
  return [...(list.length ? list : p.items)].sort((a, b) => b.stage - a.stage)[0];
};
const btn = 'rounded-lg border border-border/60 bg-card px-3 py-1.5 text-xs transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md';

function Board({ close, target }: { close: () => void; target: HTMLElement }) {
  const { vault: v, profile: p, error: err } = useVault();
  const [view, setView] = useState<'board' | 'pair'>('board');
  const [over, setOver] = useState(-1);
  const [msg, setMsg] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);

  const drop = (e: DragEvent, stage: number) => {
    e.preventDefault(); e.stopPropagation(); setOver(-1);
    const id = e.dataTransfer.getData('text/vault');
    if (id) void editProfile(p.id, (x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, stage } : i)) }));
    else void add(p.id, images(e.dataTransfer.files).map((f) => toItem(f, stage)));
  };
  const folder = (list: FileList | null) => {
    const files = images(list);
    const found = files.flatMap((f) => (stageOf(f) < 0 ? [] : [toItem(f, stageOf(f))]));
    void add(p.id, found);
    setMsg(`${found.length}장 분류 완료` + (files.length > found.length ? `, ${files.length - found.length}장은 단계를 알 수 없어 제외` : ''));
  };
  const scenes = [...new Set(p.items.map((i) => i.scene))].sort((a, b) => +a - +b);

  const card = (i: Item) => (
    <figure key={i.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/vault', i.id)}
      className="group relative overflow-hidden rounded-lg border border-border/60 bg-background shadow-sm transition duration-300 animate-in fade-in zoom-in-95 hover:-translate-y-0.5 hover:shadow-lg">
      <img src={url(i.blob)} alt={i.name} className="aspect-[3/4] w-full object-cover" />
      <figcaption className="flex items-center gap-1 px-2 py-1 text-[11px]">
        <span className="flex-1 truncate" title={i.name}>{i.name}</span>
        <button title="장면 번호 바꾸기" onClick={() => { const n = prompt('장면 번호', i.scene); if (n && /^\d+$/.test(n)) void editProfile(p.id, (x) => ({ ...x, items: x.items.map((y) => (y.id === i.id ? { ...y, scene: String(+n) } : y)) })); }}>#{i.scene}</button>
        <button aria-label="삭제" className="opacity-50 hover:opacity-100" onClick={() => void editProfile(p.id, (x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}>✕</button>
      </figcaption>
    </figure>
  );

  return createPortal(
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="작가 화풍 스튜디오"
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(-1); }}>
      <header className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-card px-4 py-3">
        <h2 className="mr-3 font-bold">🎨 작가 화풍 스튜디오</h2>
        {v.profiles.map((x) => <button key={x.id} aria-pressed={x.id === p.id} className={`${btn} ${x.id === p.id ? '!border-primary font-bold' : ''}`} onClick={() => void update((s) => ({ ...s, active: x.id }))}>{x.name}</button>)}
        <button className={btn} onClick={() => { const name = prompt('새 화풍 이름')?.trim(); if (name) { const id = crypto.randomUUID(); void update((s) => ({ active: id, profiles: [...s.profiles, { id, name, items: [] }] })); } }}>＋ 새 화풍</button>
        <span className="flex-1" />
        <button className={btn} onClick={() => setView(view === 'board' ? 'pair' : 'board')}>{view === 'board' ? '🔗 페어링 보기' : '▦ 단계 보드'}</button>
        <label className={`${btn} cursor-pointer`}>📁 폴더 통째로 가져오기
          <input type="file" multiple hidden ref={(el) => el?.setAttribute('webkitdirectory', '')} onChange={(e) => { folder(e.target.files); e.target.value = ''; }} /></label>
        <button className={btn} onClick={close} aria-label="닫기">✕</button>
      </header>
      <p role="status" className="px-4 pt-2 text-xs text-muted-foreground">{err || msg}</p>
      <details className="px-4 py-1 text-xs"><summary className="cursor-pointer font-bold">💬 대사 말투</summary>
        <textarea key={p.id + (p.lines ?? '')} defaultValue={p.lines} rows={4} placeholder="대사를 한 줄에 하나씩" className="my-1 w-full rounded-md border bg-card p-2" onBlur={(e) => { const lines = e.target.value; void editProfile(p.id, (x) => ({ ...x, lines })); }} />
        <button className={btn} onClick={() => { const i = repOf({ ...p, items: p.items.filter((x) => x.stage === 4) }); if (!i) return setMsg('완성원고를 먼저 넣어 주세요.'); setMsg('대사 읽는 중…'); readLines(p.id, i.blob).then(() => setMsg('대사 읽기 완료'), (e: Error) => setMsg(e.message)); }}>대표 원고에서 대사 읽기</button>
      </details>
      {view === 'board' ? (
        <main className="flex flex-1 gap-1 overflow-auto p-4">
          {STAGES.map((s, n) => {
            const list = p.items.filter((i) => i.stage === n);
            return <div key={s} className="contents">
              {n > 0 && <span aria-hidden className="self-center text-muted-foreground">›</span>}
              <section onDragOver={(e) => { e.preventDefault(); setOver(n); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(-1); }} onDrop={(e) => drop(e, n)}
                className={`flex min-w-40 flex-1 flex-col gap-2 overflow-y-auto rounded-xl border p-2 transition ${over === n ? 'scale-[1.02] border-primary bg-primary/10' : 'border-border/60 bg-card'}`}>
                <h3 className="flex justify-between text-sm font-bold"><span>{'①②③④⑤'[n]} {s}</span><span className="text-muted-foreground">{list.length}</span></h3>
                {list.map(card)}
                <label className="cursor-pointer rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground hover:border-primary">
                  ＋ 끌어다 놓기<input type="file" accept="image/*" multiple hidden onChange={(e) => { void add(p.id, images(e.target.files).map((f) => toItem(f, n))); e.target.value = ''; }} /></label>
              </section>
            </div>;
          })}
        </main>
      ) : (
        <main className="flex-1 space-y-3 overflow-auto p-4">
          {!scenes.length && <p className="text-sm text-muted-foreground">보드에 샘플을 넣으면 같은 번호끼리 짝지어집니다.</p>}
          {scenes.map((sc) => <div key={sc} className={`flex w-max items-center rounded-xl border bg-card p-3 ${p.rep === sc ? 'border-primary shadow-lg' : 'border-border/60'}`}>
            <button className="w-20 text-sm" aria-pressed={p.rep === sc} title="대표 샘플 지정" onClick={() => void editProfile(p.id, (x) => ({ ...x, rep: sc }))}><span className="block text-2xl text-primary">{p.rep === sc ? '★' : '☆'}</span>장면 {sc}</button>
            {[1, 2, 4].map((n, k) => {
              const i = p.items.find((x) => x.scene === sc && x.stage === n);
              return <div key={n} className="flex items-center">
                {k > 0 && <span aria-hidden className="h-px w-10 bg-primary/60" />}
                <div className="w-36 text-center text-xs">{i ? card(i) : <div className="grid aspect-[3/4] place-items-center rounded-lg border border-dashed text-muted-foreground">비어 있음</div>}{STAGES[n]}</div>
              </div>;
            })}
          </div>)}
        </main>
      )}
    </div>, target);
}

// 현재 화풍의 대표 샘플을 엔진에 넘길 data URL로 변환
export async function styleRefDataUrl(key?: string) {
  await load();
  const p = vault.profiles.find((x) => x.id === vault.active) ?? vault.profiles[0]!;
  const top = repOf(p);
  const stage = ['conti', 'dessin', 'lineart'].indexOf(key ?? '');
  const rep = p.items.find((i) => i.scene === top?.scene && i.stage === stage) ?? top;
  if (!rep) return undefined;
  return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(rep.blob); });
}

export function StyleVaultCard() {
  const { vault: v, profile: p } = useVault();
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const rep = repOf(p);
  return <div className="space-y-2 border-b p-2 text-xs">
    <button className="group relative block h-40 w-full overflow-hidden rounded-xl border border-border/60 bg-muted shadow-sm transition hover:border-primary hover:shadow-lg" onClick={(e) => setOpen(e.currentTarget.ownerDocument.body)}>
      {rep ? <img src={url(rep.blob)} alt={`${p.name} 기준 샘플`} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /> : <span className="text-muted-foreground">＋ 기준 샘플 등록</span>}
      <span className="absolute inset-x-0 bottom-0 bg-background/85 px-2 py-1 text-left font-bold">{p.rep ? '★ ' : ''}{p.name} · 샘플 보드 열기</span>
    </button>
    <select aria-label="작가 화풍 전환" className="w-full rounded-md border bg-card p-1" value={p.id} onChange={(e) => void update((s) => ({ ...s, active: e.target.value }))}>
      {v.profiles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
    {open && <Board target={open} close={() => setOpen(null)} />}
  </div>;
}

/** 지금 공정에 맞는 보관함 아이템. 누르면 현재 컷에 새 레이어로 올립니다. */
export function VaultChips({ stage }: { stage: number }) {
  const s = useStudio();
  const { profile } = useVault();
  const list = profile.items.filter((i) => i.stage === stage - 1).slice(0, 8);
  const put = async (item: Item) => {
    try {
      const img = await createImageBitmap(item.blob);
      addLayer(s, item.name, (ctx, w, h) => { const k = Math.min(w / img.width, h / img.height); ctx.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k); });
    } catch { toast.error('이미지를 읽지 못했습니다.'); }
  };
  return <>{list.map((i) => <button key={i.id} className="tp-chip" title={`${i.name} 적용`} onClick={() => void put(i)}><img src={url(i.blob)} alt="" style={{ width: 16, height: 16, objectFit: 'cover', display: 'inline' }} /> {i.name.slice(0, 10)}</button>)}</>;
}
