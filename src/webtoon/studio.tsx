import { applyEffect } from './effects';
import { Hideable } from './Hideable';
import { inScope, presetLists, presetMeta } from './configStore';
// 8대 콘텐츠: 4-1 제작 순서, 4-2 프리셋, 9번 작품 목록, 캐릭터 일괄 캐스팅
import { useEffect, useState } from 'react';
import { CastSlots, useCharacters } from './Cast';
import { FloatWindow } from './FloatWindow';
import { useStudio } from './store';
import { AuthorPresetChips } from './AuthorRuleBuilderModal';
import { MiniIcon, StylePresets } from './StylePresets';
import * as db from './storage';

/** 단계이름@내부단계(0 글, 1 콘티, 2 데생, 3 선, 4 색, 5 마감):프리셋 */
const RAW: Record<string, string> = {
  웹툰: '이야기@0:사이다·빠른전개,치밀한 복선·반전,감성 서사형,웹소설 원작 각색톤|콘티@1:세로 스크롤 호흡,액션 역동적 컷,시선 유도 배치|데생@2:지저분한 선 지우기,깔끔한 선 정리,인체 비율 보정,투시 가이드 적용|펜선@3:G펜 강약 선화,둥근펜 섬세 선화,웹툰 표준 깔끔선,손떨림 보정|컬러@4:셀 채색(애니풍),수채화 감성 채색,드라마틱 역광 조명,밑색 자동 분리|대사@5:스마트 말풍선,긴장감 집중선/효과음,대사 가독성 자동 정렬',
  만화: '스토리@0:왕도 소년만화,순정·감성 드라마,미스터리 추리극,4컷 개그/일상|콘티(네임)@1:페이지 넘김 반전,2페이지 펼침 컷|밑그림@2:연필 러프 질감,지저분한 선 정리,동세 강조 스케치|펜터치@3:거친 극화 먹선,섬세한 순정 펜선,배경 자 정밀선|스크린톤@4:60선 기본 망점,그라데이션 음영톤,감정 배경 톤,스크래치 효과|식자@5:세로쓰기 출판 폰트,손글씨 감정 대사,의성어 타이포',
  일러스트: '컨셉 기획@0:판타지 캐릭터 시트,현대 감성 표지,게임 원화 컨셉,SD 굿즈|구도 러프@2:황금비율 구도,광각 로우앵글,인물 클로즈업,캐릭터 연동 포즈|선화@3:무테 스타일,얇은 연필선,굵은 팝아트 외곽선|채색@4:반무테 입체 채색,꾸덕한 유화/아크릴,투명 수채화,셀 애니메이션|후보정/조명@5:시네마틱 림라이트,글로우/빛망울,색수차 필름감,종이 텍스처',
  광고: '카피/기획@0:3초 후킹 쇼츠 광고,감성 브랜드 스토리,특장점 비교,B2B 신뢰형 카피|스토리보드@1:15초 CF 구성,제품 클로즈업 앵글,모델(캐릭터) 연동|비주얼 시안@2:고급 스튜디오 조명,미니멀 제품 누끼,팝한 프로모션 배너|모션/합성@4:역동적 줌인 트랜지션,강조 텍스트 팝업,로고 엔딩 모션|성우/사운드@5:활기찬 쇼호스트 톤,차분한 나레이션,경쾌한 광고 징글',
  유튜브: '주제/대본@0:정보·리뷰 10분 구성,썰·스토리텔링형,1분 쇼츠 요약,오프닝 5초 이탈방지|썸네일 기획@1:시선강탈 대비 컬러,궁금증 유발 키워드,캐릭터 리액션 배치|컷/자료 배치@2:대본 기반 자동 컷편집,자료화면 자동 매칭,화면 분할 비교|자막/예능효과@3:예능형 강조 자막,정보성 하단 바,리액션 효과음/스티커|음성/BGM@5:AI 유튜버 더빙,무음 구간 자동 제거,잔잔한 토크 BGM',
  동영상: '시나리오@0:브이로그 타임라인,시네마틱 단편 구성,홍보/인터뷰 구성|컷 편집@1:비트 맞춤 컷,16:9➔9:16 세로 자동 리프레임,J-컷/L-컷 연결|트랜지션/모션@2:부드러운 디졸브,스피드 램프,키프레임 줌/패닝|색보정(LUT)@4:시네마틱 틸앤오렌지,필름 빈티지 톤,화사한 인물 톤|오디오 믹싱@5:배경 노이즈 제거,대사 우선 오토덕킹,공간감 리버브',
  애니메이션: '스토리@0:TV 애니 1화 기승전결,극장판 시네마틱 서사,숏폼 루프 애니메이션|콘티@1:카메라 워크 지정,타이밍 배분|원화@2:핵심 키프레임 포즈,어니언 스킨 잔상,역동적 액션 과장|동화(중간)@3:AI 자동 중간 프레임 생성,12fps 리미티드 애니,24fps 풀애니|컬러@4:애니메이션 셀 채색,그림자 2단 분리,배경 미술 톤 매칭|촬영/소리@5:빛번짐(블룸) 효과,AI 성우 립싱크 더빙,효과음 자동 매칭',
  사운드: '대본/큐시트@0:오디오 드라마 대본,장면별 효과음 큐시트,캐릭터별 목소리 배정|음성 녹음/AI더빙@1:캐릭터 1~N AI 성우 연동,감정 톤 조절,무전기/전화기 필터|효과음(SFX)@3:발걸음/일상 폴리,타격/폭발 액션 SFX,날씨/환경음|배경음악(BGM)@4:긴장감 서스펜스,웅장한 오케스트라,잔잔한 피아노 감성|마스터링@5:노이즈 캔슬링,방송 표준 음량 평준화,입체 스테레오 확장',
};
export const FLOW = Object.fromEntries(Object.entries(RAW).map(([m, v]) => [m, v.split('|').map((part) => {
  const [head, list] = part.split(/:(?=[^@]*$)/) as [string, string];
  const [name, code] = head.split('@') as [string, string];
  return { name, code: Number(code), presets: list.split(',') };
})]));
export const modeLabel = (m: string) => (m === '유튜브' ? '유튜브 콘텐츠' : m);
export const stepName = (m: string, code: number) => FLOW[m]?.find((s) => s.code === code)?.name ?? '';
export const codes = (m: string) => (FLOW[m] ?? FLOW['웹툰']!).map((s) => s.code);

const read = <T,>(k: string, base: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? base; } catch { return base; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 */ } };
type Map1 = Record<string, string[]>;
type Extra = Record<string, { color?: string; voice?: string }>;
let current = '';
/** AI에 함께 보낼 선택 프리셋과 캐릭터 고유 설정 */
export function picked(castIds: string[] = []) {
  const extra = read<Extra>('tp.charExtra', {});
  const chars = castIds.map((id) => extra[id]).map((e) => e && [e.color && `고유색 ${e.color}`, e.voice && `목소리 ${e.voice}`].filter(Boolean).join(' ')).filter(Boolean);
  return [...(read<Map1>('tp.sel', {})[current] ?? []), ...chars].join(', ');
}

export function Presets({ mode, stage }: { mode: string; stage: number }) {
  const s = useStudio();
  const key = `${mode}:${stage}`;
  current = key;
  const list = presetLists.use(), meta = presetMeta.use();
  const [sel, setSel] = useState<Map1>(() => read('tp.sel', {}));
  const [casting, setCasting] = useState(false);
  const chars = useCharacters(s.doc.title);
  const [extra, setExtra] = useState<Extra>(() => read('tp.charExtra', {}));
  const items = list[key] ?? FLOW[mode]?.find((x) => x.code === stage)?.presets ?? [];
  const on = sel[key] ?? [];
  const saveList = (next: string[]) => presetLists.set({ ...list, [key]: next });
  const saveSel = (next: string[]) => { const v = { ...sel, [key]: next }; setSel(v); write('tp.sel', v); };
  const tap = (p: string) => {
    saveSel(on.includes(p) ? on.filter((x) => x !== p) : [...on, p]);
    if (!on.includes(p)) applyEffect(s, p);
  };
  const add = (name: string) => { const v = name.trim(); if (v && !items.includes(v)) saveList([...items, v]); };
  // 이 단계의 프리셋 + 다른 콘텐츠에서 범위를 넓혀 둔 프리셋
  const shown = [...new Set([
    ...items.filter((p) => { const m = meta[`t:${key}:${p}`]; return !m?.hidden && inScope(m?.scope ?? `mode:${mode}`, mode, s.doc.title); }),
    ...Object.entries(meta).flatMap(([id, m]) => { const [t, from, code, ...rest] = id.split(':'); const p = rest.join(':'); const k = `${from}:${code}`;
      return t === 't' && from !== mode && Number(code) === stage && !m.hidden && m.scope && inScope(m.scope, mode, s.doc.title) && (list[k] ?? FLOW[from!]?.find((x) => x.code === stage)?.presets ?? []).includes(p) ? [p] : []; }),
  ])];
  const idOf = (p: string) => Object.keys(meta).find((id) => id.startsWith('t:') && id.endsWith(`:${stage}:${p}`) && !items.includes(p)) ?? `t:${key}:${p}`;
  const canCast = ['웹툰', '만화', '애니메이션', '광고', '사운드'].includes(mode) && stage === 1;
  return <>
    {canCast && <button className="tp-chip" onClick={() => setCasting(true)}>👥 캐릭터 1~N 일괄 캐스팅</button>}
    {shown.map((p) => <Hideable key={p} id={idOf(p)}><button className={'tp-chip ' + (on.includes(p) ? 'on' : '')} aria-pressed={on.includes(p)} onClick={() => tap(p)}><MiniIcon name={p} />{p}</button></Hideable>)}
    <AuthorPresetChips />
    <StylePresets mode={mode} work={s.doc.title} onTextPreset={add} />
    <FloatWindow open={casting} title="캐릭터 일괄 캐스팅" onClose={() => setCasting(false)}>
      <div className="tp-modal"><p>슬롯에 연결하면 이번 회차의 같은 번호 인물에 모두 적용됩니다. 컷에서 따로 지정한 배역은 유지됩니다.</p><CastSlots />
        {chars.filter((c) => s.doc.cast?.includes(c.id)).map((c) => <div key={c.id} className="tp-row"><b>{c.name}</b>
          <input type="color" aria-label="고유색" value={extra[c.id]?.color ?? '#3b82f6'} onChange={(e) => { const v = { ...extra, [c.id]: { ...extra[c.id], color: e.target.value } }; setExtra(v); write('tp.charExtra', v); }} />
          <input placeholder="목소리 톤" value={extra[c.id]?.voice ?? ''} onChange={(e) => { const v = { ...extra, [c.id]: { ...extra[c.id], voice: e.target.value } }; setExtra(v); write('tp.charExtra', v); }} /></div>)}
      </div>
    </FloatWindow>
  </>;
}

interface Tabs { open: { id: string; title: string }[]; recent: { id: string; title: string }[]; active: string }
export function ProjectMenu({ mode }: { mode: string }) {
  const s = useStudio();
  const [list, setList] = useState<{ id: string; title: string }[] | null>(null);
  const [at, setAt] = useState({ left: 0, top: 0 });
  useEffect(() => setList(null), [mode]);
  return <div className="tp-card">
    <button aria-expanded={!!list} onClick={async (e) => {
      if (list) return setList(null);
      const r = e.currentTarget.getBoundingClientRect(); setAt({ left: r.left, top: r.bottom + 6 });
      const tabs = await db.loadMeta<Tabs>('tabs'), modes = read<Record<string, string>>('tp.tabModes', {});
      setList([...(tabs?.open ?? []), ...(tabs?.recent ?? [])].filter((t) => (modes[t.id] ?? '웹툰') === mode));
    }}><b>{modeLabel(mode)} ▾</b><br />{s.doc.title} · {s.doc.episode}</button>
    {list && <div className="tp-glass tp-drop" style={{ position: 'fixed', ...at }}>
      {list.map((t) => <button key={t.id} onClick={() => { dispatchEvent(new CustomEvent('tp-tab-activate', { detail: t.id })); setList(null); }}>{t.title}</button>)}
      <button onClick={() => { dispatchEvent(new Event('tp-tab-new')); setList(null); }}>+ 새 프로젝트</button>
      <button onClick={() => { const v = prompt('작품명', s.doc.title); if (v) s.updateDoc('작품명 변경', (d) => ({ ...d, title: v })); setList(null); }}>작품명 변경</button>
    </div>}
  </div>;
}
