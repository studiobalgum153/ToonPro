import { runTask, taskSignal } from './taskMonitor';
import { splitShots, writeStory } from './ollama';
import { AuthorRulePanel } from './AuthorRulePanel';
import { loadRules } from './ruleAssembler';
import { uid } from './types';
import { loadCharacters } from './Cast';
import { storyCuts } from './storyCuts';
import { webTp } from './comfy';
// 스토리 단계: 옵션 패널, 오프라인 초안, 콘티 3가지 보기. AI는 호출하지 않습니다.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { makeScene, type Figure } from './types';
import { AiSettings, generateConti, hasModel, splitStory } from './ai';
import { layoutBubbles, parseLine } from './dialogue';
import { pace } from './rough';

export interface Row { angle: string; action: string; line: string; sfx: string; people?: Figure[]; place?: string; camera?: string; sec?: number }
export interface Plan { opt: Record<string, string>; rows: Row[] }

const DEF: Record<string, string> = { length: '단편', genre: '일상', type: '기승전결 표준', twists: '1', pos: '클라이맥스 직전', medium: '세로 스크롤 웹툰', tempo: '일반 표준', unit: '컷', amount: '24', view: '통합' };
const one = (s: string) => s.split(',');
const F = {
  length: one('단편,중편,장편,단발성 기획'),
  genre: one('판타지,로맨스,액션,스릴러,일상,드라마,SF,공포,코미디,다큐·정보'),
  type: one('왕도물,회귀·빙의·환생,먼치킨,성장물,군상극,옴니버스,기승전결 표준'),
  twists: one('0,1,2,3,4,5,6,7'),
  pos: one('초반 훅,중반 전환점,클라이맥스 직전,결말 직전'),
  tempo: one('빠른 전개,일반 표준,TV 드라마(엔딩 훅),영화적(미장센·롱테이크),광고(후킹·문제·해결·CTA),다큐·정보 전달'),
  unit: one('초,분,시간,컷,페이지'),
  view: one('글,그림,통합'),
};
const MEDIA: [string, string[]][] = [
  ['만화·웹툰', one('세로 스크롤 웹툰,출판 만화(좌철),출판 만화(우철),4컷·인스타툰')],
  ['영상·방송', one('TV 드라마,상업 영화,독립·단편 영화,애니메이션(TVA·극장판)')],
  ['뉴미디어·광고', one('상업 광고(CF·바이럴),유튜브 롱폼,유튜브 쇼츠,틱톡·릴스,뮤직비디오,게임 트레일러·시네마틱,다큐·교육 영상')],
];
const PRESETS: [string, Record<string, string>][] = [
  ['웹툰 1화', { medium: '세로 스크롤 웹툰', unit: '컷', amount: '60', tempo: '빠른 전개' }],
  ['쇼츠 60초', { medium: '유튜브 쇼츠', unit: '초', amount: '60', tempo: '빠른 전개' }],
  ['TV 광고 15초', { medium: '상업 광고(CF·바이럴)', unit: '초', amount: '15', tempo: '광고(후킹·문제·해결·CTA)' }],
  ['드라마 1부', { medium: 'TV 드라마', unit: '분', amount: '60', tempo: 'TV 드라마(엔딩 훅)' }],
];
const SHOTS = one('풀샷,미디엄샷,바스트샷,클로즈업');
const isVideo = (m: string) => !/웹툰|만화|4컷/.test(m);
const ratio = (m: string) => (/쇼츠|틱톡|웹툰/.test(m) ? '9/16' : /만화/.test(m) ? '2/3' : /4컷/.test(m) ? '1/1' : '16/9');

/** 분량 → 컷 수(추정). 컷 수는 100개까지만 만듭니다. */
export function cutCount(o: Record<string, string>) {
  const n = Math.max(0, Number(o['amount']) || 0);
  const sec = o['tempo']?.startsWith('빠른') || o['tempo']?.startsWith('광고') ? 2.5 : o['tempo']?.startsWith('영화') ? 8 : 4;
  const raw = o['unit'] === '컷' ? n : o['unit'] === '페이지' ? n * 5 : (n * (o['unit'] === '분' ? 60 : o['unit'] === '시간' ? 3600 : 1)) / sec;
  return Math.max(1, Math.round(raw));
}

function beats(tempo: string) {
  if (tempo.startsWith('광고')) return one('3초 후킹,문제 제기,해결,행동 유도(CTA)');
  if (tempo.startsWith('다큐')) return one('질문 제시,배경 설명,핵심 정보,정리');
  return one('도입,전개,위기·절정,결말');
}

function outline(o: Record<string, string>) {
  const pos = (o['pos'] || '').split('|').filter(Boolean);
  const twists = Array.from({ length: Number(o['twists']) }, (_, i) => `- 반전 ${i + 1} (${pos[i % pos.length] ?? '위치 자유'}): `);
  return [`# ${o['genre']} · ${o['type']} (${o['length']})`, `분량 ${o['amount']}${o['unit']} / ${o['tempo']}`, '', '## 한 줄 요약', '', '## 주인공과 목표', '', ...beats(o['tempo']!).flatMap((b) => [`## ${b}`, '']), '## 반전', ...(twists.length ? twists : ['- 없음'])].join('\n');
}

const prompt = (o: Record<string, string>, story: string, conti: boolean) =>
  `너는 ${o['medium']} 전문 ${conti ? '콘티 작가' : '스토리 작가'}야.\n장르: ${o['genre']} / 유형: ${o['type']} / 연재 분량: ${o['length']}\n반전: ${o['twists']}회 (${(o['pos'] || '').replace(/\|/g, ', ')})\n전개: ${o['tempo']} / 분량: ${o['amount']}${o['unit']} (약 ${cutCount(o)}컷)\n` +
  (conti ? `콘티 형식: ${o['view']}. 번호, 샷·앵글, 지문, 대사, 효과음 표로 작성해.\n` : '위 조건으로 이야기를 작성해.\n') + `\n[스토리]\n${story || '(아직 없음)'}`;

function Chips({ list, value, onPick, multi }: { list: string[]; value: string; onPick: (v: string) => void; multi?: boolean }) {
  const on = value.split('|').filter(Boolean);
  return <div className="flex flex-wrap gap-2">{list.map((v) => <button key={v} aria-pressed={on.includes(v)} className={'rounded-full border px-2 py-1 ' + (on.includes(v) ? 'border-primary bg-desk font-bold' : '')} onClick={() => onPick(!multi ? v : (on.includes(v) ? on.filter((x) => x !== v) : [...on, v]).join('|'))}>{v}</button>)}</div>;
}
const Group = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => <details open={open} className="rounded-md border p-2"><summary className="cursor-pointer font-bold">{title}</summary><div className="mt-2 space-y-2">{children}</div></details>;

export function StoryStudio({ onConti }: { onConti: (to?: number) => void }) {
  const s = useStudio();
  const o = { ...DEF, ...s.doc.plan?.opt };
  const story = s.doc.story ?? '';
  const set = (p: Record<string, string>) => s.updateDoc('기획 옵션', (d) => ({ ...d, plan: { rows: d.plan?.rows ?? [], opt: { ...d.plan?.opt, ...p } } }));
  const makeStory = async () => {
    if (story && !confirm('지금 스토리를 새 이야기로 바꿀까요?')) return;
    setBusy(true);
    try {
      await runTask('스토리 생성', async () => {
        const signal = taskSignal()!;
        const text = await writeStory(o, await loadRules(s.doc.title, s.doc.episode));
        if (!signal.aborted) s.updateDoc('스토리 작성', (d) => ({ ...d, story: text }));
      });
    } catch { /* 작업 표시줄에서 알립니다 */ } finally { setBusy(false); }
  };
  const copy = (conti: boolean) => navigator.clipboard.writeText(prompt(o, story, conti)).then(() => toast.success('프롬프트를 복사했습니다.'), () => toast.error('복사하지 못했습니다.'));
  const [busy, setBusy] = useState(false);
  const addConti = (list: Row[]) => {
    const rows = pace(list);
    const scenes = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) => {
      const part = rows.slice(i * 6, i * 6 + 6);
      const sc = makeScene(`콘티 장면 ${i + 1}`, part.length);
      return { ...sc, cuts: sc.cuts.map((c, j) => {
        const r = part[j]!, said = r.line ? parseLine(r.line) : null;
        return { ...c, shot: r.angle, figures: r.people ?? [], ...(r.place !== undefined && { place: r.place }), ...(r.camera !== undefined && { camera: r.camera }), ...(r.sec !== undefined && { sec: r.sec }), sfx: r.sfx, bubbles: said ? layoutBubbles([said]) : [], note: r.action };
      }) };
    });
    s.updateDoc('콘티 생성', (d) => ({ ...d, scenes: [...d.scenes, ...scenes] }));
    s.selectCut(scenes[0]!.cuts[0]!.id);
    onConti();
  };
  const doConti = async (to: number) => {
    const signal = taskSignal()!;
    if (busy) return;
    let rows: (ReturnType<typeof storyCuts>[number] & { prompt?: string; who?: string[] })[] = storyCuts(story);
    if (!rows.length) { toast.info('스토리를 먼저 적어 주세요.'); return; }
    setBusy(true);
    try {
      rows = (await splitShots(story, Math.min(30, cutCount(o)), (await loadCharacters(s.doc.title).catch(() => [])).map((c) => c.name), await loadRules(s.doc.title, s.doc.episode))).map((c) => ({
        text: c.narration, shot: c.shot, prompt: c.prompt, who: c.characters,
        bubbles: [
          ...(c.narration ? [{ id: uid('b'), who: '', text: c.narration, x: 400, y: 100, shape: 'box' as const }] : []),
          ...c.dialogue.map((t, i) => ({ id: uid('b'), who: '', text: t, x: i % 2 ? 560 : 240, y: 320 + i * 180, shape: 'normal' as const })),
        ],
      }));
    } finally { setBusy(false); }
    if (signal.aborted) return;
    const scenes = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) => {
      const part = rows.slice(i * 6, i * 6 + 6);
      const sc = makeScene(`콘티 장면 ${i + 1}`, part.length);
      return { ...sc, cuts: sc.cuts.map((c, j) => ({ ...c, shot: part[j]!.shot, note: part[j]!.text, prompt: part[j]!.prompt ?? '', bubbles: part[j]!.bubbles, ...(part[j]!.who !== undefined && { who: part[j]!.who! }), figures: [] })) };
    });
    // 그림이 없는 이전 콘티 장면은 새 결과로 바꿉니다.
    const old = (sc: { name: string; cuts: { nodes: { id: string }[] }[] }) => sc.name.startsWith('콘티 장면') && !sc.cuts.some((c) => c.nodes.some((n) => s.layers.has(n.id)));
    s.updateDoc('콘티 생성', (d) => ({ ...d, scenes: [...d.scenes.filter((x) => !old(x)), ...scenes] }));
    s.selectCut(scenes[0]!.cuts[0]!.id);
    onConti(to);
    const ids = scenes.flatMap((sc) => sc.cuts.map((c) => c.id));
    void (window.tp ?? webTp).status().then((st) => {
      if (s.doc.autoDraw === false) toast.info('오토가 꺼져 있어 그림은 그리지 않았습니다.');
      else if (st === 'connected') dispatchEvent(new CustomEvent('tp-generate', { detail: ids }));
      else toast.info('컷은 나눴습니다. 그림 엔진을 켠 뒤 각 컷의 재생성을 눌러 주세요.');
    });
  };
  const storyRef = useRef(makeStory); storyRef.current = makeStory;
  useEffect(() => { const on = () => void storyRef.current(); addEventListener('tp-story', on); return () => removeEventListener('tp-story', on); }, []);
  const makeConti = (to = 1) => runTask('콘티 생성', () => doConti(to)).catch(() => {});
  const contiRef = useRef(makeConti);
  contiRef.current = makeConti;
  useEffect(() => {
    const on = (e: Event) => contiRef.current((e as CustomEvent<number>).detail);
    addEventListener('tp-conti', on);
    return () => removeEventListener('tp-conti', on);
  }, []);
  const main = 'w-full rounded-md border border-primary px-2 py-2 font-bold';

  return <div className="flex min-h-0 flex-1 text-sm">
    <div className="min-w-0 flex-1 space-y-3 overflow-auto p-4">
      <textarea key={story} defaultValue={story} aria-label="스토리" placeholder="이야기를 적거나 오른쪽에서 초안 틀을 만드세요." rows={12} className="w-full rounded-md border bg-card p-3" onBlur={(e) => { const v = e.currentTarget.value; if (v !== story) s.updateDoc('스토리 입력', (d) => ({ ...d, story: v })); }} />
    </div>
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card">
      <AuthorRulePanel work={s.doc.title} episode={s.doc.episode} />
      <section aria-label="스토리 옵션" className="flex min-h-0 flex-1 flex-col">
        <b className="border-b px-3 py-2">① 이 스토리 옵션</b>
        <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
          <div className="flex flex-wrap gap-2">{PRESETS.map(([name, p]) => <button key={name} className="rounded-full border px-2 py-1" onClick={() => set(p)}>⚡ {name}</button>)}</div>
          <Group title="기본 기획" open>연재 분량<Chips list={F.length} value={o['length']!} onPick={(length) => set({ length })} />장르<Chips list={F.genre} value={o['genre']!} onPick={(genre) => set({ genre })} />이야기 유형<Chips list={F.type} value={o['type']!} onPick={(type) => set({ type })} /></Group>
          <Group title="전개·반전">반전 횟수<Chips list={F.twists} value={o['twists']!} onPick={(twists) => set({ twists })} />반전 위치<Chips multi list={F.pos} value={o['pos']!} onPick={(pos) => set({ pos })} /></Group>
        </div>
        <div className="flex gap-2 px-3 pb-2"><button className={main} onClick={makeStory}>✨ 이야기 틀 만들기</button><button className="w-full rounded-md border py-1" onClick={() => copy(false)}>AI용 프롬프트 복사</button></div>
      </section>
      <section aria-label="콘티 옵션" className="flex min-h-0 flex-1 flex-col border-t-4">
        <b className="border-b px-3 py-2">② 다음 단계: 콘티 옵션</b>
        <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
          <Group title="매체" open><select aria-label="콘티 매체" className="w-full rounded-md border bg-card p-1" value={o['medium']} onChange={(e) => set({ medium: e.target.value })}>{MEDIA.map(([g, list]) => <optgroup key={g} label={g}>{list.map((m) => <option key={m}>{m}</option>)}</optgroup>)}</select></Group>
          <Group title="전개 템포"><Chips list={F.tempo} value={o['tempo']!} onPick={(tempo) => set({ tempo })} /></Group>
          <Group title="출력 스타일"><Chips list={F.view} value={o['view']!} onPick={(view) => set({ view })} /></Group>
          <Group title="분량" open>
          <div className="flex gap-2"><input key={o['amount']} type="number" min="1" aria-label="분량" defaultValue={o['amount']} className="w-24 rounded-md border bg-card p-1" onBlur={(e) => e.currentTarget.value !== o['amount'] && set({ amount: e.currentTarget.value })} /><select aria-label="분량 단위" className="rounded-md border bg-card p-1" value={o['unit']} onChange={(e) => set({ unit: e.target.value })}>{F.unit.map((u) => <option key={u}>{u}</option>)}</select></div>
          <div>약 {cutCount(o)}컷{cutCount(o) > 100 && ' (초안은 100컷까지)'}</div>
        </Group>
          <AiSettings />
        </div>
        <div className="space-y-2 border-t p-3">
          <button className={main} disabled={busy} onClick={() => makeConti()}>{busy ? '콘티 만드는 중…' : '🎬 콘티로 변환하기'}</button>
          <button className="w-full rounded-md border py-1" onClick={() => copy(true)}>AI용 콘티 프롬프트 복사</button>
        </div>
      </section>
    </aside>
  </div>;
}
