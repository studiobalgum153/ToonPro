// Step 5: 언어 전환, 모듈 레이아웃, 웰컴 화면, 로컬 폴더 열기
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { openInNewTab } from './TabBar';

export interface Prefs { lang: 'ko' | 'en'; startLeft: boolean; rightLeft: boolean; hidePreview: boolean; hideTree: boolean }
const BASE: Prefs = { lang: 'ko', startLeft: false, rightLeft: false, hidePreview: false, hideTree: false };
let prefs: Prefs = (() => { try { return { ...BASE, ...JSON.parse(localStorage.getItem('tp.prefs') ?? '{}') }; } catch { return BASE; } })();
const subs = new Set<() => void>();
export function setPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  try { localStorage.setItem('tp.prefs', JSON.stringify(prefs)); } catch { /* 저장 불가 */ }
  subs.forEach((f) => f()); roots.forEach(walk);
}
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => prefs, () => prefs);

const EN: Record<string, string> = Object.fromEntries(`이야기=Story|스토리=Story|콘티=Storyboard|데생=Rough|펜선=Ink|컬러=Color|채색=Color|대사=Dialogue|대사·효과=Dialogue & FX|톤=Tone
웹툰=Webtoon|만화=Comics|일러스트=Illustration|광고=Ads|유튜브=YouTube|동영상=Video|애니메이션=Animation|사운드=Sound
콘텐츠 모드 / 선택=Content mode / Select|콘텐츠 모드 /=Content mode /|선택=Select|편집 중=Editing|프로젝트=Project|미리보기=Preview|레이어 트리=Layer tree
7-1 현재창 세팅=7-1 Current settings|7-2 다음단계 세팅=7-2 Next step|적용 / 다음단계 실행=Apply / Run next step|최종 완성본으로 직행=Jump to final|마지막 단계입니다=Last step
AI 허브=AI Hub|시작=Start|☰ 시작=☰ Start|펜=Pen|연필=Pencil|지우개=Eraser|올가미=Lasso|채우기=Fill|스포이드=Eyedropper|브러시=Brush|손=Hand|컷 분할=Split panel|말풍선=Bubble|AI 창으로 보내기=Send to AI|↖ 선택·이동=↖ Select/Move|🪄 마법봉=🪄 Magic wand
크기=Size|색상=Color|컷 간격=Panel gap|어니언 스킨=Onion skin|화종=Art style|표현 도구=Tool|시간대 조명=Lighting|장르=Genre|연출=Direction|데생 도구=Sketch tool
파일=File|저장=Save|편집=Edit|환경=Environment|작업 종료=Close work|대사 배분=Distribute dialogue|참고 이미지=Reference image|컷 조감도=Panel overview|자동 저장=Autosave|휴대폰 미리보기=Phone preview|작업 환경 저장=Save workspace|마감일=Deadline|PSD·PSB 가져오기=Import PSD/PSB
환경설정 · 단축키=Settings & shortcuts|프로그램 설정=Program settings|닫기=Close|화면 배치=Screen preset|도구=Tools|화면=View|실행 취소=Undo|다시 실행=Redo|기본값 복원=Restore defaults|없음=None|키를 누르세요=Press a key|툴·단축키 설정=Tools & shortcuts
엔진 세팅=Engine settings|엔진 설치 도우미=Engine setup|작품 소스=Sources|추가=Add|삭제=Delete|이름=Name
지시어 (예: 오른손 손가락을 자연스럽게)=Instruction (e.g. fix the right-hand fingers)|사이드 도크=Side dock|선택 지우기=Clear selection|컷 새로고침=Reload panel|변화 강도=Strength|선택 부분만 다시 생성 (로컬)=Regenerate selection (local)|내 레시피로 저장=Save as my recipe|웹 AI 결과 파일을 레이어로 넣기=Insert web AI result as layers|새 작품=New work|최근 작품 불러오기=Open recent|로컬 폴더 열기=Open local folder
언어 (Language)=Language|프로그램 화면 구조 (레이아웃)=Screen layout|시작 버튼 좌측 ↔ 우측=Start button left ↔ right|미리보기 ↔ 레이어 트리=Swap preview ↔ layers|미리보기 표시=Show preview|레이어 트리 표시=Show layer tree|세팅 패널 좌측 배치=Settings panel on left|전체 레이아웃 초기화=Reset layout`.split(/[|\n]/).map((p) => p.split('=')));

type Memo = Record<string, { ko: string; shown: string }>;
const memo = new WeakMap<Node, Memo>();
const roots = new Set<Node>();
function swap(n: Node, key: string, now: string, put: (v: string) => void) {
  const m = memo.get(n) ?? {}, ko = m[key]?.shown === now ? m[key]!.ko : now, en = EN[ko.trim()];
  const next = prefs.lang === 'en' && en ? ko.replace(ko.trim(), () => en) : ko;
  m[key] = { ko, shown: next }; memo.set(n, m);
  if (next !== now) put(next);
}
function walk(n: Node) {
  if (n.nodeType === 3) return swap(n, 't', n.nodeValue ?? '', (v) => { n.nodeValue = v; });
  if (n.nodeType !== 1) return;
  const e = n as Element;
  for (const a of ['title', 'placeholder', 'aria-label']) { const v = e.getAttribute(a); if (v) swap(e, a, v, (x) => e.setAttribute(a, x)); }
  if (e.tagName === 'TEXTAREA' || e.tagName === 'STYLE' || e.tagName === 'SCRIPT') return;
  // value 없는 option은 글자가 곧 값이므로 원래 값을 먼저 고정합니다.
  if (e.tagName === 'OPTION' && !e.hasAttribute('value')) e.setAttribute('value', e.textContent ?? '');
  e.childNodes.forEach(walk);
}
export function translate(root: Node) {
  roots.add(root); walk(root);
  new MutationObserver((list) => list.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(walk) : walk(m.target))))
    .observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
}
if (typeof document !== 'undefined' && document.body) setTimeout(() => translate(document.body), 0);

export function PrefsPanel() {
  const p = usePrefs();
  const chip = (on: boolean, label: string, run: () => void) => <button type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={run}>{label}</button>;
  return <div className="space-y-2">
    <h3 style={{ fontWeight: 700 }}>언어 (Language)</h3>
    <div className="flex gap-2">{chip(p.lang === 'ko', '한국어 (Korean)', () => setPrefs({ lang: 'ko' }))}{chip(p.lang === 'en', 'English', () => setPrefs({ lang: 'en' }))}</div>
    <h3 style={{ fontWeight: 700 }}>프로그램 화면 구조 (레이아웃)</h3>
    <div className="flex flex-wrap gap-2">
      {chip(p.startLeft, '시작 버튼 좌측 ↔ 우측', () => setPrefs({ startLeft: !p.startLeft }))}
      {chip(false, '미리보기 ↔ 레이어 트리', () => dispatchEvent(new Event('tp-swap')))}
      {chip(!p.hidePreview, '미리보기 표시', () => setPrefs({ hidePreview: !p.hidePreview }))}
      {chip(!p.hideTree, '레이어 트리 표시', () => setPrefs({ hideTree: !p.hideTree }))}
      {chip(p.rightLeft, '세팅 패널 좌측 배치', () => setPrefs({ rightLeft: !p.rightLeft }))}
      {chip(false, '전체 레이아웃 초기화', () => { const { lang: _, ...layout } = BASE; setPrefs(layout); dispatchEvent(new Event('tp-layout-reset')); })}
    </div>
  </div>;
}

/** toonpro/작품명/회차 폴더를 골라 가장 최근 저장 파일을 새 탭으로 엽니다. */
async function openFolder() {
  try {
    const dir = await (window as any).showDirectoryPicker();
    const files: File[] = [];
    for (const name of ['project.toon', 'autosave.toon']) { try { files.push(await (await dir.getFileHandle(name)).getFile()); } catch { /* 없음 */ } }
    const newest = files.sort((a, b) => b.lastModified - a.lastModified)[0];
    if (!newest) return void toast.error('회차 폴더를 선택해 주세요. 저장 파일(.toon)이 없습니다.');
    const { doc, images } = JSON.parse(await newest.text());
    const blobs = await Promise.all(Object.entries(images as Record<string, string>).map(async ([id, url]): Promise<[string, Blob]> => [id, await (await fetch(url)).blob()]));
    await openInNewTab(doc, blobs);
  } catch (e: any) { if (e?.name !== 'AbortError') toast.error('폴더를 열지 못했습니다.'); }
}
export function Welcome() {
  return <div className="tp-welcome"><h2>ToonPro</h2>
    <button className="tp-primary" onClick={() => dispatchEvent(new Event('tp-tab-new'))}>새 작품</button>
    <button className="tp-chip" onClick={() => dispatchEvent(new Event('tp-tab-open'))}>최근 작품 불러오기</button>
    <button className="tp-chip" onClick={() => void openFolder()}>로컬 폴더 열기</button></div>;
}
