// 스토리 단계: 옵션 패널, 오프라인 초안, 콘티 3가지 보기. AI는 호출하지 않습니다.
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useStudio } from './store';
import { makeScene } from './types';

export interface Row { angle: string; action: string; line: string; sfx: string }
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
  const n = Math.max(0, Number(o.amount) || 0);
  const sec = o.tempo?.startsWith('빠른') || o.tempo?.startsWith('광고') ? 2.5 : o.tempo?.startsWith('영화') ? 8 : 4;
  const raw = o.unit === '컷' ? n : o.unit === '페이지' ? n * 5 : (n * (o.unit === '분' ? 60 : o.unit === '시간' ? 3600 : 1)) / sec;
  return Math.max(1, Math.round(raw));
}

function beats(tempo: string) {
  if (tempo.startsWith('광고')) return one('3초 후킹,문제 제기,해결,행동 유도(CTA)');
  if (tempo.startsWith('다큐')) return one('질문 제시,배경 설명,핵심 정보,정리');
  return one('도입,전개,위기·절정,결말');
}

function outline(o: Record<string, string>) {
  const pos = (o.pos || '').split('|').filter(Boolean);
  const twists = Array.from({ length: Number(o.twists) }, (_, i) => `- 반전 ${i + 1} (${pos[i % pos.length] ?? '위치 자유'}): `);
  return [`# ${o.genre} · ${o.type} (${o.length})`, `분량 ${o.amount}${o.unit} / ${o.tempo}`, '', '## 한 줄 요약', '', '## 주인공과 목표', '', ...beats(o.tempo!).flatMap((b) => [`## ${b}`, '']), '## 반전', ...(twists.length ? twists : ['- 없음'])].join('\n');
}

function draftRows(o: Record<string, string>): Row[] {
  const n = Math.min(100, cutCount(o));
  const b = beats(o.tempo!);
  return Array.from({ length: n }, (_, i) => ({ angle: SHOTS[i % SHOTS.length]!, action: `[${b[Math.floor((i * b.length) / n)]}] `, line: '', sfx: '' }));
}

const prompt = (o: Record<string, string>, story: string, conti: boolean) =>
  `너는 ${o.medium} 전문 ${conti ? '콘티 작가' : '스토리 작가'}야.\n장르: ${o.genre} / 유형: ${o.type} / 연재 분량: ${o.length}\n반전: ${o.twists}회 (${(o.pos || '').replace(/\|/g, ', ')})\n전개: ${o.tempo} / 분량: ${o.amount}${o.unit} (약 ${cutCount(o)}컷)\n` +
  (conti ? `콘티 형식: ${o.view}. 번호, 샷·앵글, 지문, 대사, 효과음 표로 작성해.\n` : '위 조건으로 이야기를 작성해.\n') + `\n[스토리]\n${story || '(아직 없음)'}`;

function Chips({ list, value, onPick, multi }: { list: string[]; value: string; onPick: (v: string) => void; multi?: boolean }) {
  const on = value.split('|').filter(Boolean);
  return <div className="flex flex-wrap gap-2">{list.map((v) => <button key={v} aria-pressed={on.includes(v)} className={'rounded-full border px-2 py-1 ' + (on.includes(v) ? 'border-primary bg-desk font-bold' : '')} onClick={() => onPick(!multi ? v : (on.includes(v) ? on.filter((x) => x !== v) : [...on, v]).join('|'))}>{v}</button>)}</div>;
}
const Group = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => <details open={open} className="rounded-md border p-2"><summary className="cursor-pointer font-bold">{title}</summary><div className="mt-2 space-y-2">{children}</div></details>;

export function StoryStudio({ onDraw }: { onDraw: () => void }) {
  const s = useStudio();
  const [tab, setTab] = useState<'story' | 'conti'>('story');
  const o = { ...DEF, ...s.doc.plan?.opt };
  const rows = s.doc.plan?.rows ?? [];
  const story = s.doc.story ?? '';
  const set = (p: Record<string, string>) => s.updateDoc('기획 옵션', (d) => ({ ...d, plan: { rows: d.plan?.rows ?? [], opt: { ...d.plan?.opt, ...p } } }));
  const setRows = (next: Row[]) => s.updateDoc('콘티 수정', (d) => ({ ...d, plan: { opt: d.plan?.opt ?? {}, rows: next } }));
  const makeStory = () => { if (!story || confirm('지금 스토리를 새 초안 틀로 바꿀까요?')) s.updateDoc('스토리 초안', (d) => ({ ...d, story: outline(o) })); };
  const makeConti = () => { if (!rows.length || confirm('지금 콘티를 새 초안으로 바꿀까요?')) setRows(draftRows(o)); };
  const copy = () => navigator.clipboard.writeText(prompt(o, story, tab === 'conti')).then(() => toast.success('프롬프트를 복사했습니다.'), () => toast.error('복사하지 못했습니다.'));
  const apply = () => {
    const scenes = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) => {
      const part = rows.slice(i * 6, i * 6 + 6);
      const sc = makeScene(`콘티 장면 ${i + 1}`, part.length);
      return { ...sc, cuts: sc.cuts.map((c, j) => { const r = part[j]!; return { ...c, note: [r.angle, r.action, r.line && `대사: ${r.line}`, r.sfx && `효과음: ${r.sfx}`].filter(Boolean).join(' / ') }; }) };
    });
    s.updateDoc('콘티를 컷으로 추가', (d) => ({ ...d, scenes: [...d.scenes, ...scenes] }));
    s.selectCut(scenes[0]!.cuts[0]!.id);
    toast.success(`장면 ${scenes.length}개, 컷 ${rows.length}개를 추가했습니다.`);
  };
  const cell = (i: number, k: keyof Row, label: string) => <textarea key={k + rows[i]![k]} defaultValue={rows[i]![k]} aria-label={label} placeholder={label} rows={2} className="w-full rounded-md border bg-card p-1" onBlur={(e) => { const v = e.currentTarget.value; if (v !== rows[i]![k]) setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); }} />;
  const time = (i: number) => (isVideo(o.medium!) && (o.unit === '초' || o.unit === '분') ? ` · ${Math.round((i * Number(o.amount) * (o.unit === '분' ? 60 : 1)) / rows.length)}초` : '');
  const main = 'w-full rounded-md border border-primary px-2 py-2 font-bold';

  return <div className="flex min-h-0 flex-1 text-sm">
    <div className="min-w-0 flex-1 space-y-3 overflow-auto p-4">
      <textarea key={story} defaultValue={story} aria-label="스토리" placeholder="이야기를 적거나 오른쪽에서 초안 틀을 만드세요." rows={12} className="w-full rounded-md border bg-card p-3" onBlur={(e) => { const v = e.currentTarget.value; if (v !== story) s.updateDoc('스토리 입력', (d) => ({ ...d, story: v })); }} />
      {rows.length > 0 && <>
        <div className="flex items-center justify-between gap-2"><Chips list={F.view} value={o.view!} onPick={(view) => set({ view })} /><button className="rounded-md border border-primary px-2 py-1" onClick={apply}>장면 트리에 새 컷으로 추가</button></div>
        {rows.map((_, i) => <div key={i} className="flex gap-3 rounded-md border bg-card p-2">
          {o.view !== '글' && <div className="grid w-40 shrink-0 place-items-center self-start border-2" style={{ aspectRatio: ratio(o.medium!) }}><span>{rows[i]!.angle}</span></div>}
          <div className="min-w-0 flex-1 space-y-1">
            <b>#{i + 1}{time(i)}</b>
            {o.view !== '그림' && <div className="grid grid-cols-2 gap-1">{cell(i, 'angle', '샷·앵글')}{cell(i, 'action', '지문')}{cell(i, 'line', '대사')}{cell(i, 'sfx', '효과음')}</div>}
          </div>
        </div>)}
      </>}
    </div>
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card">
      <div className="space-y-2 border-b p-3">
        <div className="flex flex-wrap gap-2">{PRESETS.map(([name, p]) => <button key={name} className="rounded-full border px-2 py-1" onClick={() => set(p)}>⚡ {name}</button>)}</div>
        <div className="flex gap-2">{(['story', 'conti'] as const).map((t) => <button key={t} className={'flex-1 rounded-md border py-1 ' + (tab === t ? 'border-primary font-bold' : '')} onClick={() => setTab(t)}>{t === 'story' ? '스토리 설정' : '콘티 변환 설정'}</button>)}</div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        {tab === 'story' ? <>
          <Group title="기본 기획" open>연재 분량<Chips list={F.length} value={o.length!} onPick={(length) => set({ length })} />장르<Chips list={F.genre} value={o.genre!} onPick={(genre) => set({ genre })} />이야기 유형<Chips list={F.type} value={o.type!} onPick={(type) => set({ type })} /></Group>
          <Group title="전개·반전">반전 횟수<Chips list={F.twists} value={o.twists!} onPick={(twists) => set({ twists })} />반전 위치<Chips multi list={F.pos} value={o.pos!} onPick={(pos) => set({ pos })} /></Group>
        </> : <>
          <Group title="매체" open><select aria-label="콘티 매체" className="w-full rounded-md border bg-card p-1" value={o.medium} onChange={(e) => set({ medium: e.target.value })}>{MEDIA.map(([g, list]) => <optgroup key={g} label={g}>{list.map((m) => <option key={m}>{m}</option>)}</optgroup>)}</select></Group>
          <Group title="전개 템포"><Chips list={F.tempo} value={o.tempo!} onPick={(tempo) => set({ tempo })} /></Group>
          <Group title="출력 스타일"><Chips list={F.view} value={o.view!} onPick={(view) => set({ view })} /></Group>
        </>}
        <Group title="분량" open>
          <div className="flex gap-2"><input key={o.amount} type="number" min="1" aria-label="분량" defaultValue={o.amount} className="w-24 rounded-md border bg-card p-1" onBlur={(e) => e.currentTarget.value !== o.amount && set({ amount: e.currentTarget.value })} /><select aria-label="분량 단위" className="rounded-md border bg-card p-1" value={o.unit} onChange={(e) => set({ unit: e.target.value })}>{F.unit.map((u) => <option key={u}>{u}</option>)}</select></div>
          <div>약 {cutCount(o)}컷{cutCount(o) > 100 && ' (초안은 100컷까지)'}</div>
        </Group>
      </div>
      <div className="space-y-2 border-t p-3">
        {tab === 'story' && <button className={main} onClick={makeStory}>✨ 이야기 틀 만들기</button>}
        <button className={main} onClick={makeConti}>🎬 콘티로 변환하기</button>
        <div className="flex gap-2"><button className="flex-1 rounded-md border py-1" onClick={copy}>AI용 프롬프트 복사</button>{rows.length > 0 && <button className="flex-1 rounded-md border py-1" onClick={onDraw}>선택 컷 그리기</button>}</div>
      </div>
    </aside>
  </div>;
}
