// 단계별 AI 상의창: 대화로 정한 규칙을 작가가 확인해 저장하면 다음 생성에 반영됩니다.
import { useEffect, useRef, useState } from 'react';
import { loadRules, saveRules } from './ruleAssembler';
import { useStudio } from './store';
import { GUIDE } from './tooniGuide';
import { VOICES, getTone, getVoice, hush, record, setTone, setVoice, speak } from './voice';
import tooniImg from './tooni.png';

type Msg = { role: 'user' | 'assistant'; content: string };
const RULE = /^\s*[-*]?\s*\**(글|그림)규칙\**\s*[:：]\s*(.+)$/;
const read = (key: string): Msg[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };

const SIZE = 84;
const POS_KEY = 'tp.tooni.pos', IMG_KEY = 'tp.tooni.img';
type Pos = { x: number; y: number };
const clamp = (p: Pos): Pos => ({
  x: Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - SIZE)),
  y: Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - SIZE - 20)),
});
const startPos = (): Pos => {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null');
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return clamp(p);
  } catch { /* 저장값이 깨졌으면 기본 위치 */ }
  return clamp({ x: window.innerWidth - SIZE - 16, y: window.innerHeight - SIZE - 92 });
};
const readImg = () => { try { return localStorage.getItem(IMG_KEY) || tooniImg; } catch { return tooniImg; } };

// 대화창은 투니 왼쪽에 붙이고, 자리가 없으면 오른쪽에 붙입니다.
const talkAt = (p: Pos) => {
  const w = Math.min(360, window.innerWidth - 16), h = Math.min(520, window.innerHeight - 16);
  const left = p.x - w - 8 >= 8 ? p.x - w - 8 : Math.min(p.x + SIZE + 8, window.innerWidth - w - 8);
  return { left: Math.max(8, left), top: Math.max(8, Math.min(p.y, window.innerHeight - h - 8)), width: w, height: h };
};

const TOONI_CSS = `
.tooni-talk{position:fixed;z-index:41;display:flex;flex-direction:column;overflow:hidden;background:var(--bg-panel);color:var(--text-primary);border:1px solid var(--border-color);border-radius:14px}
.tooni-call{position:fixed;right:16px;top:64px;z-index:40;width:34px;height:34px;border-radius:50%;border:1px solid var(--border-color);background:var(--bg-panel);color:var(--text-primary);font-weight:800;cursor:pointer}
.tooni{position:fixed;z-index:40;width:${SIZE}px;padding:0;border:0;background:none;cursor:grab;touch-action:none;user-select:none;display:flex;flex-direction:column;align-items:center;gap:2px}
.tooni img{width:${SIZE}px;height:${SIZE}px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 8px rgba(0,0,0,.35));transform-origin:50% 100%;animation:tooni-float 2.8s ease-in-out infinite}
.tooni span{font-size:12px;font-weight:700;line-height:1;padding:3px 9px;border-radius:99px;background:var(--bg-panel);color:var(--text-primary);box-shadow:0 2px 6px rgba(0,0,0,.25)}
.tooni:hover img{animation:tooni-wiggle .6s ease-in-out}
.tooni.busy img{animation:tooni-think .7s ease-in-out infinite}
.tooni.drag{cursor:grabbing}
.tooni.drag img{animation:none;transform:scale(1.12) rotate(-8deg);transition:transform .12s}
@keyframes tooni-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes tooni-wiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-10deg)}75%{transform:rotate(10deg)}}
@keyframes tooni-think{0%,100%{transform:scale(1,1)}50%{transform:scale(1.08,.9)}}
@media (prefers-reduced-motion:reduce){.tooni img{animation:none!important}}
`;

export function StageChat({ stage, stageName, home }: { stage: number; stageName: string; home?: boolean }) {
  const s = useStudio();
  const key = `tp.chat.${s.doc.title}.${s.doc.episode}.${stage}`;
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState<{ key: string; list: Msg[] }>(() => ({ key, list: read(key) }));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const stop = useRef<AbortController | null>(null);
  const [pos, setPos] = useState<Pos>(startPos);
  const [dragging, setDragging] = useState(false);
  const [img, setImg] = useState(readImg);
  const grab = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);
  const click = useRef(0);
  const hideTooni = () => { clearTimeout(click.current); click.current = 0; setOpen(false); setShown(false); };
  // ? 버튼이 보내는 신호로 투니를 부르거나 돌려보냅니다. 옮긴 적이 없으면 버튼 아래에 나타납니다.
  const shownRef = useRef(shown); shownRef.current = shown;
  useEffect(() => {
    const call = (e: Event) => {
      if (shownRef.current) return hideTooni();
      const r = (e as CustomEvent<DOMRect | undefined>).detail;
      let moved = false;
      try { moved = !!localStorage.getItem(POS_KEY); } catch { /* 무시 */ }
      setPos(moved || !r ? startPos() : clamp({ x: r.right - SIZE, y: r.bottom + 8 }));
      setShown(true);
    };
    window.addEventListener('tp-tooni', call);
    return () => { window.removeEventListener('tp-tooni', call); clearTimeout(click.current); };
  }, []);
  // 창 크기가 줄어도 투니가 화면 밖에 남지 않게 합니다.
  useEffect(() => {
    const fit = () => setPos((p) => clamp(p));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const drop = () => {
    const g = grab.current;
    grab.current = null; setDragging(false);
    return g;
  };

  // 올린 이미지는 작게 줄여 저장합니다. GIF는 움직임이 사라지지 않게 원본 그대로 둡니다.
  const changeImg = async (f: File) => {
    try {
      let url: string;
      if (f.type === 'image/gif') {
        if (f.size > 1_000_000) throw new Error('GIF는 1MB 이하만 쓸 수 있습니다.');
        url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
      } else {
        const bmp = await createImageBitmap(f);
        const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
        const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
        c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
        url = c.toDataURL('image/png');
      }
      localStorage.setItem(IMG_KEY, url);
      setImg(url); setNote('투니 모습을 바꿨습니다.');
    } catch (e) { setNote(`이미지 변경 실패: ${(e as Error).message}`); }
  };
  const resetImg = () => {
    try { localStorage.removeItem(IMG_KEY); } catch { /* 무시 */ }
    setImg(tooniImg); setNote('기본 투니로 돌렸습니다.');
  };
  const list = log.key === key ? log.list : read(key);
  useEffect(() => { setNote(''); setSaved([]); }, [key]);
  const keep = (k: string, next: Msg[]) => {
    setLog({ key: k, list: next });
    try { localStorage.setItem(k, JSON.stringify(next.slice(-40))); } catch { /* 저장 공간이 없으면 화면에만 남깁니다 */ }
  };

  const [voiceOn, setVoiceOn] = useState(() => { try { return localStorage.getItem('tp.tooni.voice') !== '0'; } catch { return true; } });
  const [voiceId, setVoiceId] = useState(getVoice);
  const [tone, setToneState] = useState(getTone);
  const hear = () => void speak('안녕! 나는 투니야. 오늘은 무슨 장면을 그려 볼까?', setNote);
  const [mic, setMic] = useState<'off' | 'on' | 'work'>('off');
  const rec = useRef<Awaited<ReturnType<typeof record>> | null>(null);
  const limit = useRef(0);
  const openRef = useRef(open); openRef.current = open;
  const quiet = () => { clearTimeout(limit.current); rec.current?.cancel(); rec.current = null; setMic('off'); hush(); };
  useEffect(() => { if (!open) quiet(); }, [open]);
  useEffect(() => quiet, []);

  const listen = async () => {
    clearTimeout(limit.current);
    const r = rec.current;
    try {
      if (r) {
        rec.current = null; setMic('work');
        const heard = await r.stop();
        setMic('off');
        if (!openRef.current) return;
        if (!heard) return setNote('말소리를 듣지 못했습니다.');
        setNote(''); await send(heard);
        return;
      }
      hush(); setMic('work');
      const next = await record(setNote);
      if (!openRef.current) { next.cancel(); return setMic('off'); }
      rec.current = next; setMic('on'); setNote('듣고 있어요. 다 말하면 ■를 누르세요. (최대 30초)');
      limit.current = window.setTimeout(() => void listenRef.current(), 30000);
    } catch (e) { setMic('off'); setNote((e as Error).message); }
  };
  const listenRef = useRef(listen); listenRef.current = listen;

  const send = async (spoken?: string) => {
    const q = (spoken ?? text).trim();
    if (!q || busy) return;
    const k = key, next: Msg[] = [...list, { role: 'user', content: q }];
    keep(k, next); setText(''); setBusy(true); setNote('');
    stop.current = new AbortController();
    try {
      const rules = await loadRules(s.doc.title, s.doc.episode);
      const { nodes: _, ...cut } = (s.cut ?? {}) as { nodes?: unknown };
      const system = [
        '반드시 한국어(한글)로만 답한다. 중국어와 한자는 절대 쓰지 않는다. 영어는 그림 태그에만 쓴다.',
        `너의 이름은 "투니"이고, 웹툰 작가와 편하게 대화하는 조수다. 지금 작업 단계는 "${stageName}"이다.`,
        '인사, 잡담, 일반적인 질문에는 작품 이야기를 억지로 꺼내지 말고 자연스럽게 짧게 답한다. 아래 작품 정보는 작가가 작품을 물을 때만 쓴다.',
        '작가의 의도를 짧게 되짚어 확인하고, 모호하면 한 번에 하나만 질문한다. 작품 내용을 마음대로 지어내지 않는다.',
        '앞으로 계속 지켜야 할 내용이 나오면 답의 마지막에 한 줄씩 제안한다.',
        '글에 관한 것은 "글규칙: 한국어 문장", 그림에 관한 것은 "그림규칙: 한국어 설명 | english image tags" 형식. 빼야 하는 그림 태그는 앞에 - 를 붙인다.',
        `작품: ${s.doc.title}`,
        `저장된 규칙: ${[rules.global, rules.episode].filter(Boolean).join(' / ') || '없음'}`,
        `현재 컷 정보: ${JSON.stringify(cut).slice(0, 1500)}`,
        `프로그램 사용법·메뉴를 물으면 아래 안내서에 있는 내용만 두세 문장으로 답한다. 안내서에 없으면 모른다고 말한다.\n${GUIDE}`,
      ].join('\n');
      const chat = async (messages: { role: string; content: string }[]) => {
        const res = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', signal: stop.current!.signal, body: JSON.stringify({ model: 'qwen2.5:7b', stream: false, keep_alive: 0, options: { temperature: 0.3, num_ctx: 8192 }, messages }) });
        if (!res.ok) throw new Error(`글 엔진 오류 ${res.status}`);
        return String((await res.json()).message?.content ?? '').trim();
      };
      const HAN = /[\u4e00-\u9fff]/;
      // 예전에 섞여 들어간 중국어 답은 다음 대화에 넘기지 않습니다(따라 쓰는 것을 막습니다).
      const messages = [{ role: 'system', content: system }, ...next.slice(-12).filter((m) => m.role === 'user' || !HAN.test(m.content))];
      let answer = await chat(messages);
      // 중국어가 섞이면 한 번 다시 받고, 그래도 남으면 해당 줄을 뺍니다.
      if (HAN.test(answer)) answer = await chat([...messages, { role: 'assistant', content: answer }, { role: 'user', content: '방금 답을 중국어와 한자 없이 한국어(한글)로만 다시 써 줘.' }]);
      answer = answer.split('\n').filter((line) => !HAN.test(line)).join('\n').trim();
      if (!answer) throw new Error('글 엔진이 빈 답을 보냈습니다.');
      keep(k, [...next, { role: 'assistant', content: answer }]);
      if (voiceOn && openRef.current) void speak(answer, setNote);
    } catch (e) {
      setText(q); keep(k, list);
      setNote((e as Error).name === 'AbortError' ? '중단했습니다.' : e instanceof TypeError ? '글 엔진(Ollama)에 연결할 수 없습니다.' : (e as Error).message);
    }
    setBusy(false);
  };

  const remember = async (kind: string, body: string, id: string) => {
    try {
      const r = await loadRules(s.doc.title, s.doc.episode);
      const add = (a: string, b: string) => (a.split('\n').includes(b) ? a : [a, b].filter(Boolean).join('\n'));
      const [ko = '', en = ''] = body.split('|').map((x) => x.trim());
      const next = { ...r, global: add(r.global, ko) };
      if (kind === '그림' && en) next.art = add(r.art, en);
      await saveRules(s.doc.title, s.doc.episode, next);
      setSaved((v) => [...v, id]);
      setNote(kind === '그림' && (!en || /[가-힣]/.test(en)) ? '저장했지만 영어 태그가 없어 그림에는 반영되지 않습니다.' : '규칙을 저장했습니다.');
    } catch (e) { setNote(`저장 실패: ${(e as Error).message}`); }
  };

  return <>
    <style>{TOONI_CSS}</style>
    {home && <button type="button" className="tooni-call" title="투니 부르기" aria-label="투니 부르기" onClick={(e) => dispatchEvent(new CustomEvent('tp-tooni', { detail: e.currentTarget.getBoundingClientRect() }))}>?</button>}
    {shown && <button type="button" className={`tooni${dragging ? ' drag' : ''}${busy ? ' busy' : ''}`} style={{ left: pos.x, top: pos.y }}
      title="누르면 상의 · 더블클릭하면 숨기기 · 꾹 잡고 끌면 이동" aria-label="투니와 상의"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        grab.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const g = grab.current;
        if (!g) return;
        if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6) return;
        g.moved = true; setDragging(true);
        setPos(clamp({ x: e.clientX - g.dx, y: e.clientY - g.dy }));
      }}
      onPointerUp={(e) => {
        const g = drop();
        if (!g) return;
        if (!g.moved) {
          // 잠깐 기다려 한 번 클릭(상의창)과 더블클릭(숨기기)을 구분합니다.
          if (click.current) return hideTooni();
          click.current = window.setTimeout(() => { click.current = 0; setOpen((v) => !v); }, 280);
          return;
        }
        try { localStorage.setItem(POS_KEY, JSON.stringify(clamp({ x: e.clientX - g.dx, y: e.clientY - g.dy }))); } catch { /* 위치 저장 생략 */ }
      }}
      onPointerCancel={() => { drop(); }}
      onClick={(e) => { if (e.detail === 0) setOpen(true); }}>
      <img src={img} alt="" draggable={false} />
      <span>투니</span>
    </button>}
    {shown && open && <div role="dialog" aria-label="투니와 상의" className="tp-glass tooni-talk" style={talkAt(pos)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setOpen(false); }}>
      <header className="flex items-center justify-between border-b px-3 py-2"><b>{`투니와 상의 · ${stageName}`}</b><button type="button" aria-label="닫기" onClick={() => setOpen(false)}>✕</button></header>
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3 text-sm">
        <div className="flex items-center gap-2">
          <img src={img} alt="" className="h-9 w-9 object-contain" />
          <b className="flex-1">투니</b>
          <button type="button" className="tp-chip" onClick={() => file.current?.click()}>이미지 바꾸기</button>
          {img !== tooniImg && <button type="button" className="tp-chip" onClick={resetImg}>기본으로</button>}
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void changeImg(f); }} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="투니 목소리" className="rounded border bg-card p-1" value={voiceId} onChange={(e) => { setVoice(e.target.value); setVoiceId(e.target.value); hear(); }}>
            {VOICES.map((v) => <option key={v} value={v}>목소리 {v}</option>)}
          </select>
          <label className="flex items-center gap-1">어린 느낌
            <input type="range" min="1" max="1.4" step="0.05" value={tone} onChange={(e) => { const v = Number(e.target.value); setTone(v); setToneState(v); }} />
          </label>
          <button type="button" className="tp-chip" onClick={hear}>▶ 들어보기</button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto">
          {!list.length && <p>이 단계에서 원하는 것을 편하게 말씀해 주세요.</p>}
          {list.map((m, i) => <div key={i} className={'rounded-lg border p-2 whitespace-pre-wrap ' + (m.role === 'user' ? 'ml-8 bg-muted' : 'mr-8')}>
            {m.content}
            {m.role === 'assistant' && m.content.split('\n').map((line, j) => {
              const found = line.match(RULE), id = `${i}-${j}`;
              return found && <button key={id} type="button" className="tp-chip mt-1 block" disabled={saved.includes(id)} onClick={() => void remember(found[1]!, found[2]!, id)}>{saved.includes(id) ? '저장됨' : `규칙으로 저장: ${found[2]!.split('|')[0]}`}</button>;
            })}
          </div>)}
        </div>
        <p role="status">{busy ? '생각하는 중...' : note}</p>
        <textarea className="w-full rounded border bg-card p-2" rows={3} value={text} placeholder="예: 주인공 눈은 작고 날카롭게" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <div className="flex gap-2">
          <button type="button" className="tp-chip on flex-1" disabled={busy || !text.trim()} onClick={() => void send()}>보내기</button>
          <button type="button" className={'tp-chip' + (mic === 'on' ? ' on' : '')} disabled={busy || mic === 'work'} onClick={() => void listen()}>{mic === 'on' ? '■ 말 끝' : '🎤 말하기'}</button>
          <button type="button" className="tp-chip" aria-pressed={voiceOn} title="답을 소리로 읽기" onClick={() => { hush(); setVoiceOn(!voiceOn); try { localStorage.setItem('tp.tooni.voice', voiceOn ? '0' : '1'); } catch { /* 무시 */ } }}>{voiceOn ? '🔊' : '🔇'}</button>
          {busy ? <button type="button" className="tp-chip" onClick={() => stop.current?.abort()}>중단</button> : <button type="button" className="tp-chip" onClick={() => keep(key, [])}>대화 지우기</button>}
        </div>
      </div>
    </div>}
  </>;
}
