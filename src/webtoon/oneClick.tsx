// 스토리 → 완성본: 컷 분할 → 작화 → 더빙 → MP4 또는 원고 저장을 한 번에 실행합니다.
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { splitShots } from './ollama';
import { dub, loadCharacters, scriptLines, type Clip, type Voice } from './Cast';
import { webTp } from './comfy';
import { drawCut } from './Generate';
import { exportScenePng } from './files';
import { compositeCut } from './render';
import { loadRules } from './ruleAssembler';
import { storyCuts } from './storyCuts';
import { useStudio } from './store';
import { report, runTask, taskSignal } from './taskMonitor';
import { H, W, makeScene, uid, type Cut, type Scene } from './types';

const VIDEO = ['애니메이션', '유튜브', '동영상', '광고', '사운드'];

async function toScenes(story: string, title: string, episode: string): Promise<Scene[]> {
  const names = (await loadCharacters(title).catch(() => [])).map((c) => c.name);
  let rows: { shot: string; note: string; prompt: string; who: string[]; said: string[]; narration: string }[];
  try {
    const count = Math.min(30, Math.max(1, storyCuts(story).length));
    rows = (await splitShots(story, count, names, await loadRules(title, episode))).map((c) => ({ shot: c.shot, note: c.narration, prompt: c.prompt, who: c.characters, said: c.dialogue, narration: c.narration }));
  } catch (e) {
    if (taskSignal()?.aborted) throw e;
    // 글 엔진을 못 쓰면 문장 단위로 나눕니다.
    toast.info('글 엔진 없이 문장 단위로 컷을 나눴습니다.');
    rows = storyCuts(story).map((c) => ({ shot: c.shot, note: c.text, prompt: '', who: [], said: c.bubbles.filter((b) => b.shape !== 'box').map((b) => b.text), narration: c.bubbles.find((b) => b.shape === 'box')?.text ?? '' }));
  }
  return Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) => {
    const part = rows.slice(i * 6, i * 6 + 6), scene = makeScene(`콘티 장면 ${i + 1}`, part.length);
    return { ...scene, cuts: scene.cuts.map((c, j) => {
      const r = part[j]!;
      return { ...c, shot: r.shot, note: r.note, prompt: r.prompt, who: r.who, figures: [], bubbles: [
        ...(r.narration ? [{ id: uid('b'), who: '', text: r.narration, x: 400, y: 100, shape: 'box' as const }] : []),
        ...r.said.map((text, n) => ({ id: uid('b'), who: r.who.length === 1 ? r.who[0]! : '', text, x: n % 2 ? 560 : 240, y: 320 + n * 180, shape: 'normal' as const })),
      ] };
    }) };
  });
}

/** 컷을 이어 붙이고 대사 음성을 맞춰 녹화합니다. */
async function record(cuts: Cut[], layers: Map<string, HTMLCanvasElement>, clips: Clip[], tall: boolean, name: string) {
  const out = Object.assign(document.createElement('canvas'), { width: tall ? 1080 : 1920, height: tall ? 1920 : 1080 });
  const page = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = out.getContext('2d')!, k = Math.min(out.width / W, out.height / H);
  const type = ['video/mp4', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m))!;
  const ac = new AudioContext(), audio = ac.createMediaStreamDestination();
  const draw = (zoom: number) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, out.width, out.height); const w = W * k * zoom, h = H * k * zoom; ctx.drawImage(page, (out.width - w) / 2, (out.height - h) / 2, w, h); };
  const rec = new MediaRecorder(new MediaStream([...out.captureStream(24).getVideoTracks(), ...audio.stream.getAudioTracks()]), { mimeType: type });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  try {
    await ac.resume();
    compositeCut(page.getContext('2d')!, cuts[0]!, layers); draw(1); rec.start();
    for (const [i, cut] of cuts.entries()) {
      report(`영상 만드는 중 ${i + 1}/${cuts.length}컷 (창을 켜 두세요)`, Math.round((i / cuts.length) * 100), true);
      compositeCut(page.getContext('2d')!, cut, layers);
      let at = 0;
      for (const clip of clips.filter((c) => c.cutId === cut.id)) {
        const src = ac.createBufferSource(); src.buffer = await ac.decodeAudioData(await clip.blob.arrayBuffer()); src.connect(audio); src.start(ac.currentTime + at); at += src.buffer.duration + 0.2;
      }
      const total = Math.max(cut.sec ?? 2, at), begin = performance.now();
      for (let t = 0; t < total; t = (performance.now() - begin) / 1000) {
        if (taskSignal()?.aborted) throw new Error('취소했습니다.');
        report(`영상 만드는 중 ${i + 1}/${cuts.length}컷 (창을 켜 두세요)`, Math.round((i / cuts.length) * 100), true);
        draw(1 + 0.05 * (t / total));
        await new Promise((ok) => setTimeout(ok, 1000 / 24));
      }
    }
    await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
  } finally { if (rec.state !== 'inactive') rec.stop(); void ac.close(); }
  const url = URL.createObjectURL(new Blob(chunks, { type }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}.${type.endsWith('mp4') ? 'mp4' : 'webm'}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function OneClick({ mode }: { mode: string }) {
  const s = useStudio();
  const latest = useRef(s); latest.current = s;
  const [busy, setBusy] = useState(false);
  const start = async () => {
    const story = latest.current.doc.story?.trim();
    if (!story || !storyCuts(story).length) return void toast.error('스토리 단계에 이야기를 먼저 적어 주세요.');
    setBusy(true);
    try {
      await runTask('스토리 → 완성본', async () => {
        const signal = taskSignal()!;
        const stop = () => { if (signal.aborted) throw new Error('취소했습니다.'); };
        report('그림 엔진 확인 중');
        if (mode !== '사운드' && (await (window.tp ?? webTp).status()) !== 'connected') throw new Error('그림 엔진에 연결할 수 없습니다. 켠 뒤 다시 눌러 주세요.');
        report('1/4 AI 컷 분할 중');
        const { title, episode } = latest.current.doc;
        const scenes = await toScenes(story, title, episode); stop();
        latest.current.updateDoc('완성본 컷 분할', (d) => ({ ...d, scenes: [...d.scenes.filter((x) => !(x.name.startsWith('콘티 장면') && !x.cuts.some((c) => c.nodes.some((n) => latest.current.layers.has(n.id))))), ...scenes] }));
        latest.current.selectCut(scenes[0]!.cuts[0]!.id);
        const cuts = scenes.flatMap((x) => x.cuts);
        if (mode !== '사운드') for (const [i, cut] of cuts.entries()) { await drawCut(latest.current, 4, cut, i + 1, i, cuts.length); stop(); }
        const fresh = () => { const ids = new Set(scenes.map((x) => x.id)); return latest.current.doc.scenes.filter((x) => ids.has(x.id)); };
        await new Promise((ok) => setTimeout(ok, 300)); // 화면 상태 반영 대기
        let clips: Clip[] = [], silent = '';
        try {
          let voices: Record<string, Voice> = {};
          try { voices = JSON.parse(localStorage.getItem(`tp.voice.${title}`) ?? '{}'); } catch { /* 기본 목소리 */ }
          const lines = scriptLines(fresh().flatMap((x) => x.cuts));
          clips = await dub(lines, voices, {}, (i) => report(`3/4 성우 더빙 ${i + 1}/${lines.length}`));
        } catch (e) { stop(); silent = (e as Error).message; }
        stop();
        if (VIDEO.includes(mode)) await record(fresh().flatMap((x) => x.cuts), latest.current.layers, clips, mode === '광고', title);
        else for (const scene of fresh()) exportScenePng(scene, latest.current.layers, latest.current.ws.gap);
        if (silent) toast.warning(`음성 없이 완성했습니다: ${silent}`);
        else toast.success('완성본을 저장했습니다.');
      });
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  return <button className="tp-primary tp-oneclick" disabled={busy} onClick={() => void start()}>{busy ? '생성 중…' : '⚡ 스토리 → 완성본 즉시 생성'}</button>;
}
