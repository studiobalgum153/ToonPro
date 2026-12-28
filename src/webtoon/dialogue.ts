// 대사 원고 → 컷별 말풍선 배분 (위치는 작가가 조정)
import { H, W, uid, type Bubble, type BubbleShape } from "./types";

export interface ScriptLine {
  who: string;
  text: string;
  shape: BubbleShape;
}

/** 문장 끝과 괄호로 말풍선 모양을 고릅니다. */
export function detectShape(text: string): BubbleShape {
  const t = text.trim();
  if (/^[(（].*[)）]$/.test(t)) return "thought";
  if (/[!！]+[?？]*$/.test(t)) return "shout";
  if (/[?？]+$/.test(t)) return "question";
  if (/(…|\.{3})$/.test(t)) return "whisper";
  return "normal";
}

export function parseLine(raw: string): ScriptLine | null {
  const line = raw.trim();
  if (!line) return null;
  const m = /^([^:：\s][^:：]{0,11})[:：]\s*(.+)$/.exec(line);
  const who = m?.[1]?.trim() ?? "";
  const text = (m?.[2] ?? line).trim();
  return { who, text, shape: detectShape(text) };
}

const isBreak = (l: string) => /^\s*(-{3,}|#\s*컷.*|\[\s*컷.*\])\s*$/.test(l);

/**
 * 원고를 컷 단위 묶음으로 나눕니다.
 * - 빈 줄, `---`, `#컷`, `[컷 2]` 이 있으면 그 자리에서 컷이 바뀝니다.
 * - 구분이 전혀 없으면 줄을 컷 수에 맞춰 순서대로 고르게 나눕니다.
 * - 묶음이 컷보다 많으면 남는 대사는 마지막 컷에 모읍니다.
 */
export function splitScript(script: string, cutCount: number): ScriptLine[][] {
  if (cutCount < 1) return [];
  const rows = script.replace(/\r/g, "").split("\n");
  const groups: ScriptLine[][] = [];
  let cur: ScriptLine[] = [];
  let explicit = false;
  const flush = () => { if (cur.length) groups.push(cur); cur = []; };
  for (const row of rows) {
    if (!row.trim() || isBreak(row)) {
      if (cur.length || groups.length) explicit = explicit || cur.length > 0 || isBreak(row);
      flush();
      continue;
    }
    const line = parseLine(row);
    if (line) cur.push(line);
  }
  flush();
  if (!groups.length) return [];

  let result: ScriptLine[][];
  if (groups.length === 1 && !explicit) {
    const lines = groups[0] ?? [];
    const per = Math.ceil(lines.length / cutCount);
    result = [];
    for (let i = 0; i < lines.length; i += per) result.push(lines.slice(i, i + per));
  } else result = groups;

  if (result.length > cutCount) {
    const head = result.slice(0, cutCount - 1);
    head.push(result.slice(cutCount - 1).flat());
    result = head;
  }
  return result;
}

/** 한 컷 안의 대사를 위에서 아래로, 오른쪽·왼쪽 번갈아 배치합니다. */
export function layoutBubbles(lines: ScriptLine[], offset = 0): Bubble[] {
  const step = Math.min(190, (H - 240) / Math.max(1, lines.length + offset));
  return lines.map((l, i) => {
    const k = i + offset;
    return {
      id: uid("b"),
      who: l.who,
      text: l.text,
      shape: l.shape,
      x: k % 2 === 0 ? W * 0.68 : W * 0.32,
      y: 150 + k * step,
    };
  });
}
