import { PasswordInput } from './PasswordInput';
import { targetCuts } from './workSpec';
import { dialogueStyle } from './StyleVault';
// 콘티 생성 AI: 오프라인(Ollama 등 내 PC)과 온라인 서비스를 같은 방식(OpenAI 호환)으로 부릅니다.
import { useState } from 'react';
import { toast } from 'sonner';
import type { Row } from './StoryStudio';
import { PLACES, POSES } from './rough';

export interface Ai { url: string; model: string; key: string }
type Mode = 'offline' | 'online';
interface Saved { mode: Mode; offline: Ai; online: Ai }
const KEY = 'toonpro.ai';
const BASE: Saved = { mode: 'offline', offline: { url: 'http://localhost:11434/v1', model: '', key: '' }, online: { url: 'https://api.openai.com/v1', model: '', key: '' } };
const load = (): Saved => { try { return { ...BASE, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return BASE; } };
const headers = (a: Ai): Record<string, string> => ({ 'Content-Type': 'application/json', ...(a.key && { Authorization: `Bearer ${a.key}` }) });
const base = (a: Ai) => a.url.trim().replace(/\/+$/, '');

export const hasModel = () => { const s = load(); return !!s[s.mode].model; };

/** AI 없이: 스토리 문장을 컷에 차례로 나눕니다. */
export function splitStory(story: string, count: number): Row[] {
  const parts = story.split('\n').filter((l) => !/^\s*(#|-|분량)/.test(l)).join('\n').split(/\n|(?<=[.!?。])\s+/).map((x) => x.trim()).filter(Boolean);
  const n = Math.max(1, Math.min(count, parts.length));
  return Array.from({ length: n }, (_, i) => {
    const text = parts.slice(Math.floor((i * parts.length) / n), Math.floor(((i + 1) * parts.length) / n)).join(' ');
    const talk = /^[^:：]{1,10}[:：]/.test(text);
    return { angle: '', action: talk ? '' : text, line: talk ? text : '', sfx: '', people: [{ name: talk ? text.split(/[:：]/)[0]! : '인물', x: 0.5, size: 0.6 }] };
  });
}

export function parseRows(text: string): Row[] {
  const from = text.indexOf('['), to = text.lastIndexOf(']');
  const list: unknown = JSON.parse(text.slice(from, to + 1));
  if (!Array.isArray(list) || !list.length) throw new Error('콘티 목록이 비어 있습니다.');
  const unit = (v: unknown, d: number) => (typeof v === 'number' ? Math.max(0.1, Math.min(1, v)) : d);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return list.map((r) => ({ angle: str(r?.angle), action: str(r?.action), line: str(r?.line), sfx: str(r?.sfx), place: str(r?.place), camera: str(r?.camera), sec: typeof r?.sec === 'number' ? r.sec : 0, people: (Array.isArray(r?.people) ? r.people : []).map((p: { name?: unknown; x?: unknown; size?: unknown; pose?: unknown }) => ({ name: str(p?.name), x: unit(p?.x, 0.5), size: unit(p?.size, 0.6), pose: str(p?.pose) })) }));
}

export async function generateConti(story: string, opt: Record<string, string>, count: number): Promise<Row[]> {
  count = targetCuts(count);
  const s = load(), a = s[s.mode];
  if (!a.model) throw new Error('AI 설정에서 모델 이름을 넣어 주세요.');
  const res = await fetch(`${base(a)}/chat/completions`, {
    method: 'POST', headers: headers(a),
    body: JSON.stringify({ model: a.model, messages: [
      { role: 'system', content: `너는 웹툰 콘티 작가다. JSON 배열만 출력한다. 각 항목은 {"angle":"샷·앵글","action":"지문과 연출","line":"이름: 대사","sfx":"효과음","people":[{"name":"이름","x":0.5,"size":0.6,"pose":"서기"}],"place":"옥상","camera":"줌인","sec":3} 이며 없으면 빈 값이다. x는 화면 가로 위치(0~1), size는 화면 높이 대비 인물 크기(0~1)다. angle은 풀샷|미디엄샷|바스트샷|클로즈업 중 내용에 맞게 고른다. camera는 기본이 고정이며 꼭 필요한 순간에만 줌인|줌아웃|패닝을 쓴다. sec는 읽는 데 걸리는 초다. pose는 ${POSES.join('|')} 중 하나, place는 ${PLACES.join('|')} 중 하나이며 맞는 곳이 없으면 빈 문자열이다.${await dialogueStyle()}` },
      { role: 'user', content: `매체: ${opt['medium']}, 장르: ${opt['genre']}, 템포: ${opt['tempo']}, 컷 수: 정확히 ${count}개\n\n[스토리]\n${story}` },
    ] }),
  });
  if (!res.ok) throw new Error(`AI 응답 오류 ${res.status}`);
  const data = await res.json();
  return parseRows(data.choices?.[0]?.message?.content ?? '');
}

export function AiSettings() {
  const [s, setS] = useState(load);
  const [models, setModels] = useState<string[]>([]);
  const a = s[s.mode];
  const save = (next: Saved) => { setS(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { toast.error('설정을 저장하지 못했습니다.'); } };
  const set = (p: Partial<Ai>) => save({ ...s, [s.mode]: { ...a, ...p } });
  const find = () => fetch(`${base(a)}/models`, { headers: headers(a) }).then((r) => r.json()).then((d) => { setModels(d.data.map((m: { id: string }) => m.id)); toast.success('연결되었습니다.'); }).catch(() => toast.error('연결하지 못했습니다. 주소, 키, AI 실행 여부를 확인하세요.'));
  const box = 'w-full rounded-md border bg-card p-1';
  return <details className="rounded-md border p-2">
    <summary>글 AI 설정(콘티 연출용) · {s.mode === 'offline' ? '오프라인(내 PC)' : '온라인'}</summary>
    <div className="mt-2 space-y-1">
      <div className="flex gap-2">{(['offline', 'online'] as const).map((m) => <button key={m} type="button" className={'flex-1 rounded-md border py-1 ' + (s.mode === m ? 'border-primary font-bold' : '')} onClick={() => { setModels([]); save({ ...s, mode: m }); }}>{m === 'offline' ? '오프라인' : '온라인'}</button>)}</div>
      <input className={box} aria-label="AI 주소" value={a.url} onChange={(e) => set({ url: e.target.value })} />
      <input className={box} aria-label="모델 이름" placeholder="모델 이름" list="ai-models" value={a.model} onChange={(e) => set({ model: e.target.value })} />
      <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
      {s.mode === 'online' && <PasswordInput className={box} aria-label="API 키" placeholder="API 키 (이 PC에만 저장)" value={a.key} onChange={(e) => set({ key: e.target.value })} />}
      <button type="button" className="w-full rounded-md border py-1" onClick={find}>연결 확인 · 모델 찾기</button>
    </div>
  </details>;
}

/** 그림 AI용 영어 태그로 바꿉니다. 글 AI가 설정되지 않았으면 빈 문자열입니다. */
export async function toEnglish(text: string): Promise<string> {
  const s = load(), a = s[s.mode];
  if (!a.model || !text) return '';
  const res = await fetch(`${base(a)}/chat/completions`, { method: 'POST', headers: headers(a), body: JSON.stringify({ model: a.model, messages: [{ role: 'system', content: 'Convert the Korean webtoon panel description into short English danbooru-style tags for the picture only. Output tags only.' }, { role: 'user', content: text }] }) });
  return res.ok ? ((await res.json()).choices?.[0]?.message?.content ?? '') : '';
}
