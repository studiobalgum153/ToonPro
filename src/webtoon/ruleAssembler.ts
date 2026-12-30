import { ART_CHIPS, ART_PRESETS, TEXT_CHIPS, TEXT_PRESETS, type Preset } from './defaultPresets';

export interface Rules { textPreset: string; artPreset: string; chips: string[]; global: string; art: string; episode: string }
export const EMPTY: Rules = { textPreset: '', artPreset: '', chips: [], global: '', art: '', episode: '' };
type Bridge = (op: 'load' | 'save', work: string, episode: string, data?: unknown) => Promise<{ global?: Partial<Rules>; episode?: string }>;
const bridge = () => (window as unknown as { tp?: { rules?: Bridge } }).tp?.rules;
const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };

export async function loadRules(work: string, ep: string): Promise<Rules> {
  const b = bridge();
  const d = b ? await b('load', work, ep) : { global: read(`toonpro.rules.${work}`), episode: read(`toonpro.rules.${work}.${ep}`) };
  return { ...EMPTY, ...d.global, episode: d.episode ?? '' };
}
export async function saveRules(work: string, ep: string, r: Rules) {
  const { episode, ...global } = r;
  const b = bridge();
  if (b) { await b('save', work, ep, { global, episode }); return; }
  localStorage.setItem(`toonpro.rules.${work}`, JSON.stringify(global));
  localStorage.setItem(`toonpro.rules.${work}.${ep}`, JSON.stringify(episode));
}

export interface Saved { name: string; rules: Omit<Rules, 'episode'> }
export const myPresets = (): Saved[] => read('toonpro.myPresets') ?? [];
export function savePreset(name: string, { episode: _, ...rules }: Rules) {
  localStorage.setItem('toonpro.myPresets', JSON.stringify([...myPresets().filter((p) => p.name !== name), { name, rules }]));
}

const find = (list: Preset[], name: string) => list.find((p) => p.name === name);

/** 글 엔진에 보낼 프롬프트 맨 위에 작가 규칙을 붙입니다. */
export function assembleTextPrompt(r: Rules, task: string) {
  const must = [
    ...r.global.split('\n'), ...r.chips.map((c) => TEXT_CHIPS[c] ?? ''),
    ...r.episode.split('\n').map((l) => l.trim() && `(이번 회차) ${l.trim()}`),
  ].map((l) => l.trim()).filter(Boolean);
  const frame = find(TEXT_PRESETS, r.textPreset)?.rule;
  return [
    must.length ? `[CRITICAL_AUTHOR_RULES - 절대 준수 사항]\n${must.map((l, i) => `${i + 1}. ${l}`).join('\n')}` : '',
    frame ? `[전개 공식] ${frame}` : '', task,
  ].filter(Boolean).join('\n\n');
}

/** 그림 엔진용 긍정·부정 태그. 한글은 그림 모델이 읽지 못해 칩과 영어 태그만 반영합니다. */
export function assembleImagePayload(r: Rules) {
  const preset = find(ART_PRESETS, r.artPreset);
  const lines = r.art.split(/[\n,]/).map((l) => l.trim()).filter((l) => l && !/[가-힣]/.test(l));
  return {
    prompt: [preset?.tags, ...r.chips.map((c) => ART_CHIPS[c]), ...lines.filter((l) => !l.startsWith('-'))].filter(Boolean).join(', '),
    negative: [preset?.negative, ...lines.filter((l) => l.startsWith('-')).map((l) => l.slice(1))].filter(Boolean).join(', '),
  };
}
