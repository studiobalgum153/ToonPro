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

export type SketchType = 'line' | 'realistic' | 'rough';
export interface Transform { sketch: SketchType; level: 1 | 2 | 3; fine: number }
export interface TransformParams { controls: { type: 'lineart' | 'softedge' | 'openpose'; strength: number }[]; denoise: number; styleWeight: number; prompt: string }
export const loadTransform = (): Transform => ({ sketch: 'line', level: 1, fine: 0, ...read('toonpro.transform') });
export const saveTransform = (t: Transform) => localStorage.setItem('toonpro.transform', JSON.stringify(t));

/** 밑그림 유형과 변환 단계를 ControlNet·IP-Adapter 값으로 바꿉니다. fine은 선 구속 강도 보정(-0.2~0.2). */
export function applyStyleTransformParams({ sketch, level, fine }: Transform): TransformParams {
  const c = (type: TransformParams['controls'][number]['type'], s: number) => ({ type, strength: Math.round(Math.min(1, Math.max(0.1, s + fine)) * 100) / 100 });
  const semi = '(semi-realistic, detailed anatomy, dramatic lighting:1.25)';
  if (level === 1) return { controls: [c('lineart', 0.9)], denoise: 0.45, styleWeight: 0, prompt: '' };
  if (level === 2) {
    if (sketch === 'realistic') return { controls: [c('softedge', 0.6)], denoise: 0.75, styleWeight: 0.8, prompt: '' };
    return { controls: [c('lineart', sketch === 'rough' ? 0.5 : 0.7)], denoise: sketch === 'rough' ? 0.85 : 0.6, styleWeight: 0.8, prompt: '' };
  }
  if (sketch === 'realistic') return { controls: [c('openpose', 0.7), c('softedge', 0.45)], denoise: 0.95, styleWeight: 0.95, prompt: '(anime style, stylized proportions, expressive eyes:1.25)' };
  if (sketch === 'rough') return { controls: [c('lineart', 0.4)], denoise: 0.95, styleWeight: 0.95, prompt: '(highly detailed:1.2)' };
  return { controls: [c('softedge', 0.5)], denoise: 0.85, styleWeight: 0.95, prompt: semi };
}
