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

export const STUDIO_TEXT = ['대사 2줄 이내 압축', '독백·심리묘사 강화', '매화 끝 절단신공', '빠른 템포 전개', '주인공 반말 고정'];
export const STUDIO_CAMERA: Record<string, string> = { '역동적 로우앵글 강조': 'dynamic low angle', '감정선 눈동자 클로즈업': 'extreme close-up on eyes', '집중선·효과음 적극 활용': 'speed lines, impact effects', '여백 중심 영화적 구도': 'cinematic composition, negative space' };
export const STUDIO_ART: Record<string, string> = { '굵고 거친 수작업 펜선': 'bold rough hand-drawn ink lines', '깔끔한 웹툰 벡터선화': 'clean vector lineart', '드라마틱 역광 명암': 'dramatic backlighting, strong shadows', '수채화·파스텔 톤': 'watercolor, pastel colors', '배경 단순화 및 인물 집중': 'simple background, character focus' };
export const SHOTS = ['클로즈업', '바스트샷', '전신', '원경·배경'];
export const ACTS = ['기', '승', '전', '결'];
export interface StudioPreset { id: string; name: string; color: string; chips: string[]; acts: number[]; twist: number; story: string; shots: number[]; cameraNote: string; level: 1 | 2 | 3; styleId: string; art: string; artEn: string }
export const newStudio = (): StudioPreset => ({ id: crypto.randomUUID(), name: '', color: '#8b5cf6', chips: [], acts: [2, 3, 3, 2], twist: 3, story: '', shots: [25, 35, 25, 15], cameraNote: '', level: 2, styleId: '', art: '', artEn: '' });
export const studioList = (): StudioPreset[] => read('tp.studio.list') ?? [];
export const activeStudio = (): StudioPreset | undefined => studioList().find((p) => p.id === read('tp.studio.active'));
const ratio = (names: string[], v: number[]) => { const sum = v.reduce((a, b) => a + b, 0) || 1; return names.map((n, i) => `${n} ${Math.round((v[i]! / sum) * 100)}%`).join(', '); };
export const studioText = (p: StudioPreset) => [
  ...p.chips.filter((c) => STUDIO_TEXT.includes(c) || c in STUDIO_CAMERA),
  `기-승-전-결 컷 비율: ${ratio(ACTS, p.acts)}`, `반전 강도: 5단계 중 ${p.twist}`, `구도 비중: ${ratio(SHOTS, p.shots)}`,
  ...p.story.split('\n'), ...p.cameraNote.split('\n'),
].map((l) => l.trim()).filter(Boolean);
export const studioImage = (p: StudioPreset) => {
  const lines = (p.artEn || p.art).split(/[\n,]/).map((l) => l.trim()).filter((l) => l && !/[가-힣]/.test(l));
  return {
    prompt: [...p.chips.map((c) => STUDIO_ART[c] ?? STUDIO_CAMERA[c]), ...lines.filter((l) => !l.startsWith('-'))].filter(Boolean).join(', '),
    negative: lines.filter((l) => l.startsWith('-')).map((l) => l.slice(1)).join(', '),
  };
};

const find = (list: Preset[], name: string) => list.find((p) => p.name === name);

/** 글 엔진에 보낼 프롬프트 맨 위에 작가 규칙을 붙입니다. */
export function assembleTextPrompt(r: Rules, task: string) {
  const studio = activeStudio();
  const must = [
    ...(studio ? studioText(studio) : []),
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
  const studio = activeStudio();
  const top = studio ? studioImage(studio) : { prompt: '', negative: '' };
  const lines = r.art.split(/[\n,]/).map((l) => l.trim()).filter((l) => l && !/[가-힣]/.test(l));
  return {
    prompt: [top.prompt, preset?.tags, ...r.chips.map((c) => ART_CHIPS[c]), ...lines.filter((l) => !l.startsWith('-'))].filter(Boolean).join(', '),
    negative: [top.negative, preset?.negative, ...lines.filter((l) => l.startsWith('-')).map((l) => l.slice(1))].filter(Boolean).join(', '),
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
