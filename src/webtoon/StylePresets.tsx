// 4-2 작가 화풍 프리셋: 등록 창, Ollama 화풍 분석, 썸네일 버튼, 로컬 저장
import { Gated, useStates } from './engineGate';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { rpc, writeLocal } from './bridge';
import { FloatWindow } from './FloatWindow';
import { LoraTrainer, watchLora, type Lora } from './LoraTrainer';
import { loadMeta, saveMeta } from './storage';
import { Hideable } from './Hideable';
import { inScope, presetMeta } from './configStore';

export type ArtStyle = { id: string; name: string; images: string[]; rep: number; thumb: string; memo: string; line: string; color: string; lora?: Lora };
const BASE = { memo: '균일하고 깔끔한 선, 자연스러운 명암, 셀 채색', line: 'consistent line weight, clean inking', color: 'soft cel shading, balanced colors' };
const INDEX = 'toonpro/styles/index.json';
const folder = (n: string) => n.replace(/[\\/:*?"<>|.]+/g, '_').trim() || 'style';

let list: ArtStyle[] = [];
let active = (() => { try { return localStorage.getItem('tp.artStyle') ?? ''; } catch { return ''; } })();
let version = 0;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => { version++; subs.forEach((f) => f()); };
const readJson = async (path: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob((await rpc('fs:read', path)).$b), (c) => c.charCodeAt(0))));
// 브라우저 저장소가 비어 있으면 toonpro/styles 폴더에서 되살립니다.
const load = () => (loading ??= (async () => {
  const saved = await loadMeta<ArtStyle[]>('artStyles');
  if (saved) list = saved;
  else try {
    const names: string[] = await readJson(INDEX);
    list = await Promise.all(names.map((n) => readJson(`toonpro/styles/${n}/style.json`)));
  } catch { /* 저장된 화풍 없음 */ }
  emit();
})().catch((e) => { loading = null; throw e; }));
export const loadStyles = async () => { await load(); return list.map(({ id, name }) => ({ id, name })); };
function setActive(id: string) { active = id; try { localStorage.setItem('tp.artStyle', id); } catch { /* 저장 불가 */ } emit(); }
/** 반환값: PC 폴더 저장까지 성공했는지 */
async function commit(next: ArtStyle[], changed?: ArtStyle) {
  await saveMeta('artStyles', next);
  list = next; emit();
  try {
    if (changed) {
      const dir = `toonpro/styles/${folder(changed.name)}`;
      await Promise.all(changed.images.map(async (u, i) => writeLocal(`${dir}/sample_${i + 1}.${u.slice(11, u.indexOf(';'))}`, await (await fetch(u)).blob())));
      await writeLocal(`${dir}/thumb.jpg`, await (await fetch(changed.thumb)).blob());
      await writeLocal(`${dir}/style.json`, JSON.stringify(changed));
    }
    await writeLocal(INDEX, JSON.stringify(next.map((x) => folder(x.name))));
    return true;
  } catch { return false; }
}

/** 그림 생성에 넘길 선택 화풍 (컬러 단계에서만 채색 규칙 포함) */
export async function activeArtStyle(stage: string) {
  await load();
  const s = list.find((x) => x.id === active);
  if (!s) return undefined;
  const rep = s.images[s.rep] ?? s.images[0]!;
  return { lora: s.lora, prompt: [s.line, stage === 'color' ? s.color : ''].filter(Boolean).join(', '), rep, images: [rep, ...s.images.filter((u) => u !== rep)].slice(0, 4) };
}

const dataUrl = (f: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
async function shrink(src: string, size: number, square = false) {
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const k = Math.min(1, size / Math.max(img.width, img.height)), side = Math.min(img.width, img.height);
  const c = Object.assign(document.createElement('canvas'), square ? { width: size, height: size } : { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (square) g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  else g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.9);
}
async function analyze(images: string[]) {
  const api = 'http://127.0.0.1:11434/api';
  const { models } = await (await fetch(`${api}/tags`, { signal: AbortSignal.timeout(5000) })).json();
  const model = models.find((m: { name: string }) => /llava|vision|vl\b|vl:|gemma3/i.test(m.name))?.name;
  if (!model) throw new Error('비전 모델 없음 (ollama pull qwen2.5vl)');
  const small = await Promise.all(images.slice(0, 4).map(async (u) => (await shrink(u, 1024)).split(',')[1]));
  const res = await fetch(`${api}/generate`, { method: 'POST', signal: AbortSignal.timeout(180000), body: JSON.stringify({ model, images: small, stream: false, format: 'json', keep_alive: 0,
    prompt: 'These drawings are by one artist. Describe only the art style, never the characters or story. Reply in JSON with string fields: "memo" (Korean: line thickness, pen pressure, contrast, coloring tone, mood), "line" (English comma-separated image tags for linework and contrast), "color" (English comma-separated image tags for coloring and mood).' }) });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const j = JSON.parse((await res.json()).response);
  const text = (v: unknown, d: string) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' && v.trim() ? v : d);
  return { memo: text(j.memo, BASE.memo), line: text(j.line, BASE.line), color: text(j.color, BASE.color) };
}

async function addTrained(p: { id: string; name: string; images: string[]; growId?: string }, lora: Lora) {
  await load();
  const old = list.find((x) => x.id === p.growId);
  if (old) { const grown = { ...old, lora }; await commit(list.map((x) => (x === old ? grown : x)), grown); return; }
  const name = list.some((x) => folder(x.name) === folder(p.name)) ? `${p.name} ${list.length + 1}` : p.name;
  const next: ArtStyle = { ...BASE, id: p.id, name, images: p.images, rep: 0, thumb: await shrink(p.images[0]!, 64, true), lora };
  await commit([...list, next], next);
}
/** 세로로 긴 웹툰 페이지는 여백을 기준으로 한 장면씩 잘라 참조합니다. */
async function scenes(url: string) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const { width: w, height: h } = img;
  if (h <= w * 1.8) { img.close(); return [url]; }
  const probe = Object.assign(document.createElement('canvas'), { width: 64, height: h });
  const g = probe.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 64, h);
  const d = g.getImageData(0, 0, 64, h).data;
  const blank = (y: number) => { let lo = 255, hi = 0; for (let x = 0; x < 64; x++) { const v = d[(y * 64 + x) * 4 + 1]!; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo < 12 && (lo > 235 || hi < 20); };
  const out: string[] = [];
  for (let y = 0, start = -1; y <= h && out.length < 5; y++) {
    const ink = y < h && !blank(y);
    if (ink && start < 0) start = y;
    else if (!ink && start >= 0) {
      if (y - start > w * 0.4) {
        const size = Math.min(y - start, Math.round(w * 1.4)), k = Math.min(1, 1024 / w);
        const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(size * k) });
        c.getContext('2d')!.drawImage(img, 0, start, w, size, 0, 0, c.width, c.height);
        out.push(c.toDataURL('image/jpeg', 0.92));
      }
      start = -1;
    }
  }
  img.close();
  return out.length ? out : [url];
}
export function useStyles() {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => 0);
  useEffect(() => { void load().catch(() => {}); }, []);
  return list;
}
export async function removeStyle(id: string) { await load(); await commit(list.filter((x) => x.id !== id)); if (active === id) setActive(''); }
/** 학습 없이 대표 그림으로 즉시 등록 */
export async function quickStyle(name: string, images: string[], line: string) {
  await load();
  const unique = list.some((x) => folder(x.name) === folder(name)) ? `${name} ${list.length + 1}` : name;
  const next: ArtStyle = { ...BASE, line: line || BASE.line, id: crypto.randomUUID(), name: unique, images, rep: 0, thumb: await shrink(images[0]!, 64, true) };
  await commit([...list, next], next);
  setActive(next.id);
}
const empty = (): ArtStyle => ({ id: '', name: '', images: [], rep: 0, thumb: '', ...BASE });
export const MiniIcon = ({ name }: { name: string }) => <span aria-hidden style={{ display: 'inline-grid', placeItems: 'center', width: 18, height: 18, marginRight: 4, borderRadius: 4, verticalAlign: 'middle', fontSize: 10, color: '#fff', background: `hsl(${[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 42%)` }}>{name[0]}</span>;

export function StylePresets({ onTextPreset, mode = '', work = '', managerOnly = false }: { onTextPreset: (name: string) => void; mode?: string; work?: string; managerOnly?: boolean }) {
  const meta = presetMeta.use();
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => 0);
  useEffect(() => { void load().catch(() => {}); watchLora(addTrained); }, []);
  const [tab, setTab] = useState(0);
  const [form, setForm] = useState<ArtStyle | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!managerOnly) return;
    const edit = (e: Event) => { const x = list.find((y) => y.id === (e as CustomEvent<string>).detail); if (x) open(x); };
    addEventListener('tp-style-edit', edit);
    return () => removeEventListener('tp-style-edit', edit);
  }, [managerOnly]);
  const loraState = useStates()['lora'];
  useEffect(() => {
    if (managerOnly) return;
    const add = () => open(empty()), use = (e: Event) => setActive((e as CustomEvent<string>).detail);
    addEventListener('tp-style-new', add); addEventListener('tp-style-use', use);
    return () => { removeEventListener('tp-style-new', add); removeEventListener('tp-style-use', use); };
  }, [managerOnly]);
  const open = (s: ArtStyle) => { setForm(s); setTab(0); setMsg(''); setSure(false); };
  const patch = (p: Partial<ArtStyle>) => setForm((f) => f && { ...f, ...p });
  const addFiles = async (files: FileList | null) => {
    const urls = await Promise.all(Array.from(files ?? []).filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type)).map(dataUrl));
    const cut = (await Promise.all(urls.map(scenes))).flat();
    setForm((f) => f && { ...f, images: [...f.images, ...cut].slice(0, f.id ? undefined : 5) });
  };
  const remove = removeStyle;
  const save = async (run: boolean) => {
    const f = form!, name = f.name.trim();
    if (!name) return setMsg('스타일 이름을 입력해 주세요.');
    if (!f.images.length) return setMsg('샘플 그림을 1장 이상 넣어 주세요.');
    setBusy(true);
    try {
      await load();
      if (list.some((x) => x.id !== f.id && folder(x.name) === folder(name))) return setMsg('같은 이름의 스타일이 있습니다.');
      let next: ArtStyle = { ...f, name, id: f.id || crypto.randomUUID(), thumb: await shrink(f.images[f.rep] ?? f.images[0]!, 64, true) };
      let note = '저장했습니다.';
      if (run) {
        setMsg('AI가 화풍을 분석 중입니다…');
        try { next = { ...next, ...(await analyze([f.images[f.rep]!, ...f.images.filter((_, i) => i !== f.rep)])) }; note = '분석해 등록했습니다. 설명을 고친 뒤 [수정 저장]할 수 있습니다.'; }
        catch (e) { note = `분석을 건너뛰고 현재 규칙으로 등록했습니다: ${(e as Error).message}`; }
      }
      const onPc = await commit(f.id ? list.map((x) => (x.id === f.id ? next : x)) : [...list, next], next);
      setForm(next);
      setMsg(note + (onPc ? ' (toonpro/styles 폴더 저장 완료)' : ' (PC 폴더 저장 실패: ToonPro Bridge 연결 후 다시 저장해 주세요. 지금은 앱 저장소에만 있습니다)'));
    } catch { setMsg('저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
    finally { setBusy(false); }
  };
  return <>
    {!managerOnly && list.filter((s) => !meta[`a:${s.id}`]?.hidden && inScope(meta[`a:${s.id}`]?.scope ?? 'all', mode, work)).map((s) => <Hideable key={s.id} id={`a:${s.id}`}><button className={'tp-chip ' + (active === s.id ? 'on' : '')} aria-pressed={active === s.id} title="클릭: 적용 / 우클릭: 수정 / 꾹 누르기: 숨김"
      onClick={() => setActive(active === s.id ? '' : s.id)} onContextMenu={(e) => { e.preventDefault(); open(s); }}>
      <img src={s.thumb} alt="" style={{ display: 'inline-block', width: 18, height: 18, marginRight: 4, borderRadius: 4, verticalAlign: 'middle' }} />{s.name}{s.lora ? ' · LoRA' : ''}</button></Hideable>)}
    <button className="tp-chip" onClick={() => dispatchEvent(new Event('tp-author-builder'))}>+ 새 프리셋</button>
    <FloatWindow open={!!form} title="새 스타일/프리셋 등록" onClose={() => setForm(null)}>
      {form && <div className="tp-modal" onKeyDown={(e) => e.stopPropagation()} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void addFiles(e.dataTransfer.files); }}>
        {!form.id && ['빠른 스타일 참조 (1~5장, 즉시 사용)', '작가 화풍 정밀 학습 (LoRA)'].map((t, i) => <button key={t} className={'tp-chip ' + (tab === i ? 'on' : '')} aria-pressed={tab === i} style={i === 1 && loraState === 'hidden' ? { display: 'none' } : undefined} onClick={() => setTab(i)}>{t}</button>)}
        {tab === 1 ? <Gated id="lora"><LoraTrainer onQuick={quickStyle} trained={list.flatMap((s) => (s.lora ? [{ id: s.id, name: s.name, lora: s.lora }] : []))} /></Gated> : <>
        <p>① 스타일 이름</p>
        <input style={{ width: '100%' }} value={form.name} placeholder="내 고유 웹툰 화풍, 거친 액션 펜선" onChange={(e) => patch({ name: e.target.value })} />
        <p>② 작가 원고 샘플 그림 (PNG · JPG · WebP)</p>
        <label style={{ display: 'block', border: '2px dashed #777', borderRadius: 8, padding: 18, textAlign: 'center', cursor: 'pointer' }}>작가 원고 샘플 그림 불러오기 (끌어다 놓기 / 여러 장 선택)
          <input type="file" hidden multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} /></label>
        <p>③ 대표 아이콘: 그림을 클릭해 바꿉니다</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{form.images.map((u, i) => <span key={i} style={{ position: 'relative' }}>
          <img src={u} alt={`샘플 ${i + 1}`} onClick={() => patch({ rep: i })} style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: `3px solid ${i === form.rep ? '#3b82f6' : 'transparent'}` }} />
          <button aria-label="샘플 삭제" style={{ position: 'absolute', top: 0, right: 0 }} onClick={() => patch({ images: form.images.filter((_, n) => n !== i), rep: i === form.rep ? 0 : form.rep - (i < form.rep ? 1 : 0) })}>✕</button></span>)}</div>
        {([['memo', '화풍 설명 (메모)'], ['line', '선·명암 규칙 (영어, 그림 엔진에 전달)'], ['color', '채색 규칙 (영어, 컬러 단계에 전달)']] as const).map(([k, label]) => <label key={k} style={{ display: 'block', marginTop: 8 }}>{label}
          <textarea rows={2} style={{ width: '100%' }} value={form[k]} onChange={(e) => patch({ [k]: e.target.value })} /></label>)}
        <p role="status">{msg}</p>
        <button className="tp-chip on" disabled={busy} onClick={() => void save(true)}>④ AI 화풍 분석 및 스타일 등록</button>
        <button className="tp-chip" disabled={busy} onClick={() => void save(false)}>{form.id ? '수정 저장' : '분석 없이 등록'}</button>
        {form.id ? <button className="tp-chip" disabled={busy} onClick={() => { if (!sure) return setSure(true); void remove(form.id); setForm(null); }}>{sure ? '정말 삭제' : '삭제'}</button>
          : <button className="tp-chip" disabled={busy || !form.name.trim()} onClick={() => { onTextPreset(form.name); setForm(null); }}>이름만 프리셋 추가</button>}
        </>}
      </div>}
    </FloatWindow>
  </>;
}
