// Step 4: 컨텍스트 포장, 웹 AI 브릿지, 부분 인페인팅, 레이어 삽입, 내 레시피
import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react';
import { toast } from 'sonner';
import { FloatWindow } from './FloatWindow';
import { useStudio } from './store';
import { useSaved } from './Shell';
import { webTp } from './comfy';
import { comfyUrl } from './ComfyHelper';
import { cutSlots, slotIds } from './Cast';
import { assembleTextPrompt, loadRules } from './ruleAssembler';
import { toEnglish } from './ai';
import { picked } from './studio';
import { dataUrlToCanvas } from './files';
import { H, W, uid, type Cut, type LayerNode } from './types';

const AIS = [['챗GPT', 'https://chatgpt.com'], ['클로드', 'https://claude.ai'], ['미드저니', 'https://www.midjourney.com'], ['나노바나나', 'https://gemini.google.com']] as const;
interface Recipe { name: string; prompt: string; strength: number }
const make = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const g = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
export const shown = (cut: Cut, n: LayerNode): boolean => n.visible && (!n.parentId || cut.nodes.every((p) => p.id !== n.parentId || shown(cut, p)));
export function flatten(cut: Cut, layers: Map<string, HTMLCanvasElement>) {
  const c = make(), x = g(c);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  for (const n of cut.nodes) {
    const l = n.kind === 'layer' && shown(cut, n) ? layers.get(n.id) : undefined;
    if (l) { x.globalAlpha = n.opacity; x.globalCompositeOperation = n.blend as GlobalCompositeOperation; x.drawImage(l, 0, 0); }
  }
  return c;
}
const node = (kind: LayerNode['kind'], name: string, parentId: string | null): LayerNode => ({ id: uid('n'), parentId, kind, name, visible: true, locked: false, opacity: 1, blend: 'source-over', ...(kind === 'target' && { targetKind: 'effect' as const }) });
const fit = (src: HTMLCanvasElement) => {
  const c = make(), k = Math.min(W / src.width, H / src.height);
  g(c).drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k);
  return c;
};
/** 통이미지를 선(어두운 픽셀)과 색으로 나누고 배경·캐릭터·효과 칸을 만듭니다. 아래 → 위 순서. */
export function splitNodes(source: HTMLCanvasElement) {
  const flat = fit(source), img = g(flat).getImageData(0, 0, W, H);
  const line = new ImageData(W, H), color = new ImageData(new Uint8ClampedArray(img.data), W, H);
  for (let o = 0; o < img.data.length; o += 4) {
    const [r, gr, b, a] = [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!, img.data[o + 3]!];
    if (a && r * 0.299 + gr * 0.587 + b * 0.114 < 90) { line.data.set([r, gr, b, a], o); color.data.set([255, 255, 255, a], o); }
  }
  const folder = node('target', 'AI 그림', null), nodes: LayerNode[] = [folder], canvases: [string, HTMLCanvasElement][] = [];
  for (const [name, data] of [['배경'], ['캐릭터'], ['채색', color], ['선화', line], ['효과']] as [string, ImageData?][]) {
    const n = node('layer', name, folder.id), c = make();
    if (data) g(c).putImageData(data, 0, 0);
    nodes.push(n); canvases.push([n.id, c]);
  }
  return { nodes, canvases };
}

/** ComfyUI 부분 인페인팅. 결과는 선택 영역만 남긴 캔버스입니다. */
async function inpaint(base: HTMLCanvasElement, mask: HTMLCanvasElement, prompt: string, denoise: number) {
  const url = comfyUrl(), height = Math.round((832 * H) / W / 8) * 8;
  const call = async (route: string, init?: RequestInit) => { const r = await fetch(url + route, init); if (!r.ok) throw new Error(`ComfyUI ${r.status}`); return r; };
  const up = async (src: HTMLCanvasElement, bg: string) => {
    const c = make(832, height), x = g(c); x.fillStyle = bg; x.fillRect(0, 0, 832, height); x.drawImage(src, 0, 0, 832, height);
    const body = new FormData();
    body.append('image', await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!))), `${uid('tp')}.png`);
    return (await (await call('/upload/image', { method: 'POST', body })).json()).name as string;
  };
  const info = await (await call('/object_info/CheckpointLoaderSimple')).json();
  const models: string[] = info.CheckpointLoaderSimple.input.required.ckpt_name[0];
  const ckpt = models.find((m) => /xl/i.test(m)) ?? models[0];
  if (!ckpt) throw new Error('그림 모델이 없습니다.');
  const n = (class_type: string, inputs: object) => ({ class_type, inputs });
  const graph = {
    1: n('CheckpointLoaderSimple', { ckpt_name: ckpt }), 2: n('LoadImage', { image: await up(base, '#fff') }),
    3: n('LoadImage', { image: await up(mask, '#000') }), 4: n('ImageToMask', { image: ['3', 0], channel: 'red' }),
    5: n('CLIPTextEncode', { clip: ['1', 1], text: prompt }), 6: n('CLIPTextEncode', { clip: ['1', 1], text: 'worst quality, bad hands, text, watermark' }),
    7: n('VAEEncode', { pixels: ['2', 0], vae: ['1', 2] }), 8: n('SetLatentNoiseMask', { samples: ['7', 0], mask: ['4', 0] }),
    9: n('KSampler', { model: ['1', 0], positive: ['5', 0], negative: ['6', 0], latent_image: ['8', 0], seed: Math.floor(Math.random() * 1e9), steps: 28, cfg: 6, sampler_name: 'euler', scheduler: 'normal', denoise }),
    10: n('VAEDecode', { samples: ['9', 0], vae: ['1', 2] }), 11: n('SaveImage', { images: ['10', 0], filename_prefix: 'toonpro_fix' }),
  };
  const { prompt_id } = await (await call('/prompt', { method: 'POST', body: JSON.stringify({ prompt: graph }) })).json();
  for (let i = 0; i < 300; i++) {
    await new Promise((ok) => setTimeout(ok, 1000));
    const h = (await (await call(`/history/${prompt_id}`)).json())[prompt_id];
    if (h?.status?.status_str === 'error') throw new Error('생성에 실패했습니다. ComfyUI 창을 확인하세요.');
    const out = h?.outputs?.['11']?.images?.[0];
    if (!out) continue;
    const bmp = await createImageBitmap(await (await call(`/view?${new URLSearchParams(out)}`)).blob());
    const c = make(); g(c).drawImage(bmp, 0, 0, W, H);
    g(c).globalCompositeOperation = 'destination-in'; g(c).drawImage(mask, 0, 0);
    return c;
  }
  throw new Error('생성 시간이 초과되었습니다.');
}

export function RecipeChips() {
  const [list] = useSaved<Recipe[]>('tp.recipes', []);
  const [, tick] = useState(0);
  useEffect(() => { const on = () => tick((v) => v + 1); addEventListener('tp-recipes', on); return () => removeEventListener('tp-recipes', on); }, []);
  const latest: Recipe[] = (() => { try { return JSON.parse(localStorage.getItem('tp.recipes') ?? '[]'); } catch { return list; } })();
  return <>{latest.map((r) => <button key={r.name} className="tp-chip" onClick={() => dispatchEvent(new CustomEvent('tp-ai', { detail: r }))}>★ {r.name}</button>)}</>;
}

export function AiHub({ children }: { children?: ReactNode }) {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [strength, setStrength] = useState(0.65);
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<HTMLCanvasElement | null>(null);
  const [brush, setBrush] = useState(false);
  const view = useRef<HTMLCanvasElement | null>(null);
  const mask = useRef(make());
  const path = useRef<[number, number][] | null>(null);
  const live = useRef(s); live.current = s;

  const paint = () => { const c = view.current; if (!c || !shot) return; const x = g(c); x.drawImage(shot, 0, 0); x.globalAlpha = 0.45; x.drawImage(mask.current, 0, 0); x.globalAlpha = 1; };
  const reset = () => { g(mask.current).clearRect(0, 0, W, H); paint(); };
  const load = () => { const { cut, layers } = live.current; if (cut) { g(mask.current).clearRect(0, 0, W, H); setShot(flatten(cut, layers)); } };
  useEffect(paint, [shot, open]);

  const insert = (label: string, added: { nodes: LayerNode[]; canvases: [string, HTMLCanvasElement][] }) => {
    const { cut, layers, updateCut, touch } = live.current;
    if (!cut) return;
    for (const [id, c] of added.canvases) { layers.set(id, c); touch(cut.id, id); }
    updateCut(label, cut.id, (c) => ({ ...c, nodes: [...c.nodes, ...added.nodes] }));
    setTimeout(load, 100);
  };
  const addLayer = (name: string, c: HTMLCanvasElement) => { const n = node('layer', name, null); insert(name, { nodes: [n], canvases: [[n.id, c]] }); };
  const split = async (data: string) => { try { insert('AI 결과 삽입', splitNodes(await dataUrlToCanvas(data))); toast.success('레이어 트리에 넣었습니다.'); } catch { toast.error('이미지를 읽지 못했습니다.'); } };

  /** ① 캔버스 ② 캐릭터 시트 ③ 작품 규칙 */
  const pack = async () => {
    const { cut, layers, doc } = live.current;
    if (!cut) throw new Error('열린 컷이 없습니다.');
    const chars = (await (window.tp ?? webTp).items(doc.title)).filter((i) => i.kind === 'characters');
    const slots = slotIds(doc, chars);
    const cast = cutSlots(cut, slots, chars).map((i) => chars.find((c) => c.id === slots[i])).filter((c) => !!c);
    const rules = assembleTextPrompt(await loadRules(doc.title, doc.episode), text || '첨부한 컷을 다음 단계로 발전시켜 주세요.');
    const note = cast.length ? `\n첫 번째 이미지는 현재 컷, 나머지는 캐릭터 시트입니다: ${cast.map((c) => c.name).join(', ')}` : '';
    return { images: [flatten(cut, layers).toDataURL('image/png'), ...cast.flatMap((c) => c.thumbs.slice(0, 1))], text: [rules + note, picked(doc.cast ?? [])].filter(Boolean).join('\n선택 프리셋: ') };
  };

  const send = async (url: string, win: Window) => {
    const bridge = window.webtoon?.bridge;
    const tab = bridge ? null : win.open(url, '_blank');
    try {
      const p = await pack();
      if (bridge) { const ok = await bridge(url, p); toast[ok ? 'success' : 'info'](ok ? '입력창에 첨부했습니다. 확인한 뒤 직접 전송하세요.' : '로그인 후 다시 눌러 주세요. 지시문은 클립보드에 있습니다.'); return; }
      const image = await (await fetch(p.images[0]!)).blob();
      await win.navigator.clipboard.write([new ClipboardItem({ 'image/png': image, 'text/plain': new Blob([p.text], { type: 'text/plain' }) })]);
      toast.success(tab ? '복사했습니다. AI 입력창에 Ctrl+V 하세요. (캐릭터 시트는 PC 프로그램에서 자동 첨부)' : '복사했습니다. 팝업을 허용해 주세요.');
    } catch (e) { toast.error(e instanceof Error ? e.message : '보내지 못했습니다.'); }
  };

  const fix = async () => {
    if (!shot) return;
    if (!g(mask.current).getImageData(0, 0, W, H).data.some((v, i) => i % 4 === 3 && v)) return void toast.info('고칠 부분을 먼저 칠하거나 둘러 주세요.');
    setBusy(true);
    try {
      const english = await toEnglish(text).catch(() => text);
      addLayer('AI 부분 수정', await inpaint(shot, mask.current, english || text, strength));
    } catch (e) { toast.error(e instanceof Error ? e.message : '수정에 실패했습니다.'); } finally { setBusy(false); }
  };

  const save = (win: Window) => {
    const name = win.prompt('레시피 이름')?.trim();
    if (!name) return;
    try {
      const list: Recipe[] = JSON.parse(localStorage.getItem('tp.recipes') ?? '[]');
      localStorage.setItem('tp.recipes', JSON.stringify([...list.filter((r) => r.name !== name), { name, prompt: text, strength }]));
      dispatchEvent(new Event('tp-recipes'));
    } catch { toast.error('저장하지 못했습니다.'); }
  };

  useEffect(() => {
    const on = (e: Event) => { const r = (e as CustomEvent<Recipe | null>).detail; if (r) { setText(r.prompt); setStrength(r.strength); } setOpen(true); load(); };
    // 로컬 엔진이 없으면 [적용 / 다음단계 실행]은 웹 AI 창으로 이어집니다.
    const gen = () => void (window.tp ?? webTp).status().then((v) => { if (v !== 'connected') { setOpen(true); load(); } }, () => { setOpen(true); load(); });
    addEventListener('tp-ai', on); addEventListener('tp-generate', gen);
    const off = window.webtoon?.onAiImage((d) => { if (!live.current.dock) void split(d); });
    return () => { removeEventListener('tp-ai', on); removeEventListener('tp-generate', gen); off?.(); };
  }, []);

  const at = (e: RPE<HTMLCanvasElement>): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
  const stroke = (e: RPE<HTMLCanvasElement>) => {
    const p = path.current; if (!p) return;
    p.push(at(e));
    const x = g(brush ? mask.current : view.current!);
    x.strokeStyle = brush ? '#fff' : '#3b82f6'; x.lineWidth = brush ? 60 : 4; x.lineCap = 'round';
    const [a, b] = p.slice(-2); x.beginPath(); x.moveTo(...a!); x.lineTo(...(b ?? a!)); x.stroke();
    if (brush) paint();
  };
  const end = () => {
    const p = path.current; path.current = null;
    if (p && !brush) { const x = g(mask.current); x.fillStyle = '#fff'; x.beginPath(); p.forEach((q) => x.lineTo(...q)); x.fill(); paint(); }
  };

  return <FloatWindow open={open} title="AI 허브" onClose={() => setOpen(false)} width={520} height={860}>
    <div className="tp-modal">
      <header><b>AI 허브</b><button onClick={() => { s.setDock((v) => !v); }}>사이드 도크</button></header>
      <div className="tp-row" style={{ flexWrap: 'wrap', justifyContent: 'flex-start' }}>{children}</div>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="지시어 (예: 오른손 손가락을 자연스럽게)" />
      <div className="tp-row">{AIS.map(([name, url]) => <button key={url} className="tp-chip" onClick={(e) => void send(url, e.currentTarget.ownerDocument.defaultView!)}>{name}</button>)}</div>
      <label>웹 AI 결과 파일을 레이어로 넣기<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = () => void split(r.result as string); r.readAsDataURL(f); } e.target.value = ''; }} /></label>
      <div className="tp-row"><button className={'tp-chip ' + (!brush ? 'on' : '')} onClick={() => setBrush(false)}>올가미</button><button className={'tp-chip ' + (brush ? 'on' : '')} onClick={() => setBrush(true)}>브러시</button><button className="tp-chip" onClick={reset}>선택 지우기</button><button className="tp-chip" onClick={load}>컷 새로고침</button></div>
      <canvas ref={(c) => { view.current = c; }} width={W} height={H} style={{ width: '100%', touchAction: 'none', background: '#fff' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); path.current = []; stroke(e); }} onPointerMove={stroke} onPointerUp={end} />
      <label>변화 강도 {strength}<input type="range" min="0.3" max="0.95" step="0.05" value={strength} onChange={(e) => setStrength(+e.target.value)} /></label>
      <button className="tp-primary" disabled={busy} onClick={() => void fix()}>{busy ? '생성 중…' : '선택 부분만 다시 생성 (로컬)'}</button>
      <div className="tp-row">{['배경', '캐릭터', '효과'].map((n) => <button key={n} className="tp-chip" onClick={() => { if (!shot) return; const c = make(), x = g(c); x.drawImage(shot, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(mask.current, 0, 0); addLayer(n, c); }}>선택 → {n}</button>)}
        <button className="tp-chip" onClick={(e) => save(e.currentTarget.ownerDocument.defaultView!)}>내 레시피로 저장</button></div>
    </div>
  </FloatWindow>;
}
