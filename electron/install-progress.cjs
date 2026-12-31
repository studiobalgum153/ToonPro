// 설치 진행 상황 계산: 3단계 이름, 전체 진행률(0~100), 받은 용량과 속도를 화면으로 보냅니다.
const STAGES = 3;
const DONE_MESSAGE = '모든 엔진 설치가 완료되었습니다!';
// weight는 전체 게이지에서 각 작업이 차지하는 비중(대략의 용량·시간)입니다.
const plan = (models) => [
  { key: 'tool', stage: 1, title: '그림 엔진 다운로드 중', item: '압축 도구', weight: 1 },
  { key: 'comfy', stage: 1, title: '그림 엔진 다운로드 중', item: 'ComfyUI', weight: 12 },
  { key: 'extract', stage: 1, title: '그림 엔진 설치 중', item: '압축 풀기 (몇 분 걸립니다)', weight: 4 },
  ...models.map((name, i) => ({ key: `model:${i}`, stage: 2, title: '그림 모델 다운로드 중', item: `${name} (${i + 1}/${models.length})`, weight: i === 0 ? 28 : 6 })),
  { key: 'extension', stage: 2, title: '그림 모델 다운로드 중', item: '참조 확장', weight: 1 },
  { key: 'writer-download', stage: 3, title: '글 엔진 다운로드 중', item: 'Ollama', weight: 5 },
  { key: 'writer-install', stage: 3, title: '글 엔진 설치 중', item: 'Ollama', weight: 2 },
  { key: 'writer-model', stage: 3, title: '글 모델 다운로드 중', item: '글 모델', weight: 17 },
];

module.exports = function createProgress(send, models = [], now = Date.now) {
  const steps = plan(models);
  const sum = steps.reduce((n, s) => n + s.weight, 0);
  let overall = 0, current = '', sample = null, speed = 0, sentAt = 0, sentPct = -1;

  function report(key, percent = 0, received = 0, total = 0) {
    const index = steps.findIndex((s) => s.key === key);
    if (index < 0) throw new Error(`알 수 없는 설치 단계: ${key}`);
    const step = steps[index];
    const pct = Math.max(0, Math.min(100, Math.round(percent) || 0));
    const t = now();
    if (key !== current || !sample || received < sample.bytes) { current = key; sample = { t, bytes: received }; speed = 0; sentPct = -1; }
    else if (t - sample.t >= 1000) { speed = Math.round(((received - sample.bytes) * 1000) / (t - sample.t)); sample = { t, bytes: received }; }
    // 건너뛴(이미 받은) 작업은 끝난 것으로 치고, 게이지는 뒤로 가지 않게 합니다.
    const before = steps.slice(0, index).reduce((n, s) => n + s.weight, 0);
    overall = Math.max(overall, Math.min(99, Math.floor(((before + (step.weight * pct) / 100) / sum) * 100)));
    if (pct === sentPct && t - sentAt < 300) return;
    sentAt = t; sentPct = pct;
    send({ message: `${step.stage}/${STAGES} ${step.title}...`, percent: overall, step: step.stage, steps: STAGES, item: step.item, itemPercent: pct, received, total, speed, done: false });
  }

  return {
    start: () => { overall = 0; current = ''; send({ message: '설치 준비 중...', percent: 0, step: 0, steps: STAGES, done: false }); },
    at: (key) => (percent, received, total) => report(key, percent, received, total),
    done: () => { overall = 100; send({ message: DONE_MESSAGE, percent: 100, step: STAGES, steps: STAGES, done: true }); },
  };
};
module.exports.DONE_MESSAGE = DONE_MESSAGE;
