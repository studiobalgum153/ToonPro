import { targetCuts } from './workSpec';
import { engineOff } from './engineOff';
import { dialogueStyle } from './StyleVault';
import { report, taskSignal } from './taskMonitor';
// 내 PC 글 엔진(Ollama). keep_alive 0: 답한 뒤 모델을 내려 그림 엔진에 그래픽 메모리를 돌려줍니다.
import { useEffect, useState } from 'react';

import { assembleTextPrompt, EMPTY, type Rules } from './ruleAssembler';

const URL_ = 'http://127.0.0.1:11434';
const MODEL = 'qwen2.5:7b';
async function ask(prompt: string, format?: 'json', cuts = 0) {
  prompt += await dialogueStyle();
  report('글 모델을 불러오는 중...');
  const res = await fetch(`${URL_}/api/generate`, { method: 'POST', signal: taskSignal() ?? AbortSignal.timeout(600000), body: JSON.stringify({ model: MODEL, prompt, stream: true, keep_alive: 0, ...(format && { format }) }) })
    .catch(() => { throw new Error('글 엔진(Ollama)에 연결할 수 없습니다.'); });
  if (!res.ok) throw new Error(`Ollama 오류 ${res.status}: ${(await res.text()).slice(0, 150)}`);
  const reader = res.body!.getReader(), decoder = new TextDecoder();
  let rest = '', out = '';
  for (;;) {
    const { value, done } = await reader.read();
    const lines = (rest + decoder.decode(value, { stream: !done })).split('\n');
    rest = done ? '' : lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const part = JSON.parse(line);
      if (part.error) throw new Error(part.error);
      out += part.response ?? '';
    }
    const n = out.split('"shot"').length - 1;
    report(cuts ? `콘티 작성 중 (${n}컷, ${out.length}자)` : `스토리 작성 중 (${out.length}자)`, cuts ? Math.min(95, Math.round((n / cuts) * 100)) : null, out.length > 0);
    if (done) return out.trim();
  }
}

export const writeStory = (o: Record<string, string>, rules: Rules = EMPTY) =>
  ask(assembleTextPrompt(rules, `너는 한국 웹툰 스토리 작가다. 아래 조건에 맞는 이야기를 자연스러운 한국어로만 써라. 대사는 큰따옴표로 감싼다. 제목과 설명 없이 본문만 쓴다.\n조건: ${Object.entries(o).map(([k, v]) => `${k}=${v}`).join(', ')}`));

export interface Shot { shot: string; prompt: string; narration: string; dialogue: string[]; characters: string[] }
export async function splitShots(story: string, count: number, names: string[] = [], rules: Rules = EMPTY): Promise<Shot[]> {
  count = targetCuts(count);
  const text = await ask(assembleTextPrompt(rules, `다음 웹툰 스토리를 최대 ${count}컷의 콘티로 나눠라. 스토리에 없는 사건이나 대사는 만들지 마라.
JSON만 출력: {"cuts":[{"shot":"풀샷|미디엄샷|바스트샷|클로즈업|로우앵글|하이앵글","prompt":"english image tags: characters, action, place, camera","narration":"한국어 지문","dialogue":["한국어 대사"],"characters":["컷에 등장하는 인물 이름"]}]}

등록된 인물: ${names.join(', ') || '없음'}. characters에는 그 컷에 실제로 보이는 인물만 넣고, 대명사는 누구인지 판단해 등록된 이름으로 쓴다.

[스토리]
${story}`), 'json', count);
  const list = JSON.parse(text).cuts;
  if (!Array.isArray(list) || !list.length) throw new Error('콘티 목록이 비어 있습니다.');
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return list.slice(0, 30).map((c: any) => ({ shot: str(c.shot), prompt: str(c.prompt), narration: str(c.narration), characters: Array.isArray(c.characters) ? c.characters.map(str).filter(Boolean) : [], dialogue: Array.isArray(c.dialogue) ? c.dialogue.map(str).filter(Boolean) : [] }));
}

export function OllamaLight() {
  const [state, setState] = useState('🔴 글 엔진 연결 안 됨');
  useEffect(() => {
    const check = () => engineOff('text') ? setState('⚫ 글 엔진 꺼짐') : fetch(`${URL_}/api/tags`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).then(
      (d) => setState(d.models?.some((m: any) => m.name === MODEL) ? '🟢 글 엔진 연결됨' : `🟡 글 모델 없음 (${MODEL})`),
      () => setState('🔴 글 엔진 연결 안 됨'));
    void check();
    const t = setInterval(check, 10000);
    return () => clearInterval(t);
  }, []);
  return <span className="rounded-md border px-2 py-1 text-xs" title="Ollama 11434">{state}</span>;
}
