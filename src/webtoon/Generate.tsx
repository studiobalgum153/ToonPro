import { styleRefDataUrl } from './StyleVault';
import { activeArtStyle } from './StylePresets';
import { comfyUrl } from './ComfyHelper';
import { report, runTask, taskSignal, watchComfy } from './taskMonitor';
import { applyStyleTransformParams, assembleImagePayload, loadRules, loadTransform } from './ruleAssembler';
// 컷의 설명·대사·구도를 프롬프트로 바꿔 그림을 만들고, 새 레이어로 컷에 넣습니다.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cutSlots, loadCharacters, slotIds } from './Cast';
import { toEnglish } from './ai';
import { webTp } from './comfy';
import { dataUrlToCanvas } from './files';
import { useStudio } from './store';
import { engineOff } from './engineOff';
import { picked } from './studio';
import { shown, splitNodes } from './aiSystems';
import { H, W, type Cut } from './types';

const LOOK: Record<string, string> = { 만화체: 'manga style', 극화체: 'gekiga style, realistic, heavy shading', 순정만화: 'shoujo manga style, delicate lines', 연필: 'pencil strokes', 샤프: 'fine mechanical pencil lines', G펜: 'g-pen inking', 먹선: 'bold brush ink' };
const lookWords = (stage: number) => { try { const v = JSON.parse(localStorage.getItem('tp.look') ?? '{}')[stage]; return v ? `${LOOK[v.style] ?? v.style}, ${LOOK[v.tool] ?? v.tool}` : ''; } catch { return ''; } };
const STAGE: Record<number, [string, string]> = { 1: ['conti', '콘티'], 2: ['dessin', '데생'], 3: ['lineart', '펜터치'], 4: ['color', '채색'], 5: ['color', '완성'] };
const WORDS: [RegExp, string][] = [[/옥상/, 'rooftop'], [/고물상/, 'junkyard, scrap metal'], [/로봇/, 'robot'], [/두 |둘/, '2others'], [/일하/, 'working'], [/난간/, 'railing'], [/도시/, 'cityscape'], [/교실|학교/, 'classroom'], [/골목|거리/, 'street, alley'], [/방|침대/, 'bedroom'], [/숲|공원/, 'park, trees'], [/바다|해변/, 'beach, ocean'], [/하늘/, 'sky'], [/노을|석양/, 'sunset'], [/밤/, 'night'], [/비가|빗/, 'rain'], [/달리|달려|뛰/, 'running'], [/앉/, 'sitting'], [/누워|눕/, 'lying down'], [/걷|걸어/, 'walking'], [/눈물|울/, 'crying, tears'], [/웃/, 'smile'], [/놀/, 'surprised'], [/화가|분노/, 'angry'], [/뒷모습|바라보|내려다/, 'from behind'], [/클로즈/, 'close-up, face focus'], [/바스트/, 'upper body'], [/풀샷|원경|전신/, 'wide shot, full body'], [/미디엄/, 'cowboy shot'], [/하이 ?앵글/, 'from above'], [/로우 ?앵글/, 'from below'], [/그녀|여자|소녀/, '1girl'], [/그가|남자|소년/, '1boy']];
const describe = (c: Cut) => [c.shot, c.angle, c.place, c.note, ...(c.figures ?? []).map((f) => `${f.name} ${f.pose ?? ''}`), ...c.bubbles.map((b) => `${b.who ?? ''}: ${b.text}`)].filter(Boolean).join(' ');

export async function drawCut(s: ReturnType<typeof useStudio>, stage: number, cut: Cut, index: number, done: number, total: number) {
    const target = STAGE[stage];
    const signal = taskSignal()!;
    const text = [describe(cut), picked(s.doc.cast ?? [])].filter(Boolean).join(' ');
    const english = cut.prompt || await Promise.race([toEnglish(text).catch(() => ''), new Promise<string>((ok) => setTimeout(() => ok(''), 15000))]);
    const words = WORDS.filter(([re]) => re.test(text)).map(([, w]) => w);
    // 직접 그린 선이 있으면 윤곽 참조로 넘깁니다.
    const base = document.createElement('canvas');
    base.width = W; base.height = H;
    const g = base.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    let drawn = false;
    for (const n of cut.nodes) {
      const layer = n.kind === 'layer' && shown(cut, n) ? s.layers.get(n.id) : undefined;
      if (!layer) continue;
      g.drawImage(layer, 0, 0);
      drawn ||= layer.getContext('2d')!.getImageData(0, 0, W, H).data.some((v, i) => i % 4 === 3 && v > 0);
    }
    const chars = await loadCharacters(s.doc.title);
    const slots = slotIds(s.doc, chars);
    const cast = cutSlots(cut, slots, chars).map((n) => slots[n]!).filter(Boolean);
    const art = assembleImagePayload(await loadRules(s.doc.title, s.doc.episode));
    const clientId = crypto.randomUUID();
    // 4-2에서 켠 화풍이 있으면 화풍 스튜디오 샘플보다 우선합니다.
    const mine = await activeArtStyle(target![0]);
    const styleRef = mine?.lora ? undefined : mine?.rep ?? await styleRefDataUrl(target![0]);
    const transform = applyStyleTransformParams(loadTransform());
    report(`참조 이미지 준비 중 (${done + 1}/${total}컷)`, Math.round((done / total) * 100));
    const unwatch = watchComfy(comfyUrl(), clientId, '그림 그리는 중', done, total);
    const res = await (window.tp ?? webTp).generate({ ...((s.doc as { spec?: { gen: number[] } }).spec && { size: (s.doc as { spec?: { gen: number[] } }).spec!.gen }), ...(styleRef && { styleRef }), clientId, ...(mine && (mine.lora ? { lora: { ...mine.lora, strength: Number(localStorage.getItem('tp.loraStrength') ?? 0.85) } } : { styleRefs: mine.images, styleStrength: 0.6 })), transform: mine ? { ...transform, prompt: [transform.prompt, mine.lora ? [mine.lora.trigger, mine.lora.focus && `(${mine.lora.focus}:1.3)`].filter(Boolean).join(', ') : `${mine.prompt}, single scene, single panel, full bleed`].filter(Boolean).join(', ') } : transform, negative: [art.negative, mine && !mine.lora && 'comic panels, borders, speech bubbles'].filter(Boolean).join(', '), cast, work: s.doc.title, stage: target![0], label: target![1], text, cut: index, prompt: ['masterpiece, best quality, webtoon style, clean rough lineart, dynamic composition, detailed background', english || words.join(', '), art.prompt, lookWords(stage)].filter(Boolean).join(', '), base: drawn ? base.toDataURL() : '' }).finally(unwatch);
    if (signal.aborted) return;
    const added = splitNodes(await dataUrlToCanvas(res.url));
    for (const [id, c] of added.canvases) s.layers.set(id, c);
    s.updateDoc('AI 그림 생성', (d) => ({ ...d, scenes: d.scenes.map((sc) => ({ ...sc, cuts: sc.cuts.map((x) => (x.id === cut.id ? { ...x, nodes: [...x.nodes.map((n) => (n.name === 'AI 그림' ? { ...n, visible: false } : n)), ...added.nodes] } : x)) })) }));
    for (const [id] of added.canvases) s.touch(cut.id, id);
    if (res.warnings.length) toast.warning(res.warnings.join(', '));
    if (res.skipped.length) toast.info(`참조 이미지를 쓰지 못했습니다: ${res.skipped.join(', ')}`);
  }

export function GenerateButtons({ stage }: { stage: number }) {
  const s = useStudio();
  const [progress, setProgress] = useState('');
  const target = STAGE[stage];
  const queue = useRef<(ids: string[]) => void>(() => {});
  useEffect(() => {
    const on = (e: Event) => queue.current((e as CustomEvent<string[]>).detail);
    addEventListener('tp-generate', on);
    return () => removeEventListener('tp-generate', on);
  }, []);

  const run = async (all: boolean, ids?: string[]) => {
    if (!target) return;
    if (engineOff('image')) { toast.info('그림 엔진이 꺼져 있습니다. 엔진 세팅창에서 켜 주세요.'); return; }
    if (progress) { toast.info('지금 그리는 중입니다. 끝난 뒤 눌러 주세요.'); return; }
    const cuts = s.doc.scenes.flatMap((sc) => sc.cuts).map((cut, i) => ({ cut, no: i + 1 }));
    // 전체 생성은 내용이 있고 AI 그림이 아직 없는 컷만 그립니다.
    const list = cuts.filter(({ cut }) => (ids ? ids.includes(cut.id) : all ? (describe(cut) || cut.nodes.some((n) => n.name === '원본 그림')) && !cut.nodes.some((n) => n.name === 'AI 그림') : cut.id === s.cut?.id));
    if (!list.length) { toast.info('그릴 컷이 없습니다.'); return; }
    let done = 0; // 재시도하면 끝난 컷은 건너뜁니다.
    try {
      await runTask('그림 생성', async () => {
        const signal = taskSignal()!;
        try {
          while (done < list.length && !signal.aborted) { setProgress(`그리는 중 ${done + 1}/${list.length}`); await drawCut(s, stage, list[done]!.cut, list[done]!.no, done, list.length); if (!signal.aborted) done++; }
          if (!signal.aborted) toast.success('그림을 컷에 넣었습니다.');
        } finally { setProgress(''); }
      });
    } catch { /* 작업 표시줄에서 알립니다 */ } finally { setProgress(''); }
  };

  queue.current = (ids) => void run(false, ids);
  if (!target) return null;

  const btn = 'rounded-md border px-2 py-1 text-xs';
  if (progress) return <span className="text-xs">{progress}</span>;
  return <>
    <button className={btn} onClick={() => run(false)}>이 컷 그림 생성</button>
    <button className={btn} onClick={() => run(true)}>전체 {target[1]} 생성</button>
  </>;
}
