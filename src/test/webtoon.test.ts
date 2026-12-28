import { describe, expect, it } from "vitest";
import { detectShape, layoutBubbles, parseLine, splitScript } from "@/webtoon/dialogue";
import {
  cloneSubtree, daysLeft, ddayLabel, descendants, drawLeaf, leafState, makeCut, moveNode, progress,
  removeNode, sampleDoc, childrenOf, H,
} from "@/webtoon/types";

describe("대사 원고 배분", () => {
  it("느낌표·물음표·괄호·말줄임표로 말풍선 모양을 고른다", () => {
    expect(detectShape("지각이다!")).toBe("shout");
    expect(detectShape("누구니?")).toBe("question");
    expect(detectShape("뭐라고!?")).toBe("shout");
    expect(detectShape("(들켰다)")).toBe("thought");
    expect(detectShape("그게…")).toBe("whisper");
    expect(detectShape("안녕")).toBe("normal");
  });

  it("'이름: 대사' 에서 화자를 분리한다", () => {
    expect(parseLine("하늘: 안녕?")).toEqual({ who: "하늘", text: "안녕?", shape: "question" });
    expect(parseLine("그냥 대사")).toEqual({ who: "", text: "그냥 대사", shape: "normal" });
    expect(parseLine("   ")).toBeNull();
  });

  it("빈 줄마다 다음 컷으로 넘어간다", () => {
    const g = splitScript("가: 하나\n나: 둘\n\n다: 셋\n\n\n라: 넷", 3);
    expect(g.map((x) => x.map((l) => l.text))).toEqual([["하나", "둘"], ["셋"], ["넷"]]);
  });

  it("--- 와 #컷 도 컷 구분으로 쓴다", () => {
    const g = splitScript("하나\n---\n둘\n#컷 3\n셋", 5);
    expect(g.map((x) => x.length)).toEqual([1, 1, 1]);
  });

  it("구분이 없으면 줄을 컷 수에 맞춰 순서대로 나눈다", () => {
    const g = splitScript("1\n2\n3\n4\n5", 3);
    expect(g.map((x) => x.map((l) => l.text))).toEqual([["1", "2"], ["3", "4"], ["5"]]);
  });

  it("묶음이 컷보다 많으면 남는 대사는 마지막 컷에 모은다", () => {
    const g = splitScript("1\n\n2\n\n3\n\n4", 2);
    expect(g.map((x) => x.map((l) => l.text))).toEqual([["1"], ["2", "3", "4"]]);
  });

  it("말풍선은 원고 안쪽에 순서대로 놓인다", () => {
    const lines = splitScript("1\n2\n3\n4\n5\n6\n7\n8", 1)[0] ?? [];
    const bs = layoutBubbles(lines);
    expect(bs).toHaveLength(8);
    for (let i = 1; i < bs.length; i++) expect(bs[i]!.y).toBeGreaterThan(bs[i - 1]!.y);
    expect(bs.at(-1)!.y).toBeLessThan(H);
  });
});

describe("장면별 트리", () => {
  const cut = makeCut("컷 1", ["캐릭터1", "캐릭터2"]);
  const targets = childrenOf(cut.nodes, null);
  const ch1 = targets.find((t) => t.name === "캐릭터1")!;

  it("컷 > 대상 > 부위 > 선화·밑색·명암 구조로 만들어진다", () => {
    expect(targets.map((t) => t.name)).toEqual(["배경", "캐릭터1", "캐릭터2", "효과", "대사"]);
    const parts = childrenOf(cut.nodes, ch1.id);
    expect(parts.map((p) => p.name).sort()).toEqual(["머리", "몸", "복장", "아이템", "얼굴"].sort());
    expect(childrenOf(cut.nodes, parts[0]!.id).map((l) => l.name).sort()).toEqual(["명암", "밑색", "선화"]);
  });

  it("부위를 고르면 그 안의 맨 위 레이어에 그린다", () => {
    const part = childrenOf(cut.nodes, ch1.id)[0]!;
    expect(drawLeaf(cut.nodes, part.id)?.name).toBe("선화");
  });

  it("상위가 숨김·잠금이면 레이어도 숨김·잠금이다", () => {
    const part = childrenOf(cut.nodes, ch1.id)[0]!;
    const leaf = childrenOf(cut.nodes, part.id)[0]!;
    const nodes = cut.nodes.map((n) => (n.id === ch1.id ? { ...n, visible: false, locked: true } : n));
    expect(leafState(nodes, leaf.id)).toMatchObject({ visible: false, locked: true });
    expect(leafState(cut.nodes, leaf.id)).toMatchObject({ visible: true, locked: false });
  });

  it("삭제하면 하위까지 지워지고, 복제하면 하위까지 새 id 로 복사된다", () => {
    const size = 1 + descendants(cut.nodes, ch1.id).length;
    expect(removeNode(cut.nodes, ch1.id)).toHaveLength(cut.nodes.length - size);
    const [copies, map] = cloneSubtree(cut.nodes, ch1.id);
    expect(copies).toHaveLength(size);
    expect(copies[0]!.name).toBe("캐릭터1 복사");
    expect(copies.every((c) => !cut.nodes.some((n) => n.id === c.id))).toBe(true);
    expect(map.size).toBe(size);
  });

  it("같은 부모 안에서만 순서를 바꾼다", () => {
    const moved = moveNode(cut.nodes, ch1.id, 1);
    expect(childrenOf(moved, null).map((t) => t.name)).toEqual(["배경", "캐릭터2", "캐릭터1", "효과", "대사"]);
    const bg = targets[0]!;
    expect(moveNode(cut.nodes, bg.id, -1)).toBe(cut.nodes);
  });
});

describe("회차 진행률과 마감일", () => {
  it("완료한 컷 수로 진행률을 계산한다", () => {
    const doc = sampleDoc();
    expect(progress(doc)).toEqual({ done: 0, total: 5, percent: 0 });
    doc.scenes[0]!.cuts[0]!.done = true;
    doc.scenes[1]!.cuts[1]!.done = true;
    expect(progress(doc)).toEqual({ done: 2, total: 5, percent: 40 });
  });

  it("마감까지 남은 날을 D-day 로 표시한다", () => {
    const today = new Date(2026, 11, 28);
    expect(ddayLabel(daysLeft("2026-12-31", today))).toBe("D-3");
    expect(ddayLabel(daysLeft("2026-12-28", today))).toBe("D-DAY");
    expect(ddayLabel(daysLeft("2026-12-26", today))).toBe("D+2");
    expect(ddayLabel(daysLeft(null, today))).toBe("마감일 없음");
  });
});
