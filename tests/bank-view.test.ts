import { describe, it, expect } from "vitest";
import {
  matchesReview,
  missLabel,
  missLevel,
  missStatsById,
  reviewedCount,
  sortBank,
} from "../src/lib/bank-view";
import { computeMetrics } from "../src/lib/metrics";

const q = (id: string, reviewed?: boolean) => ({ id, ...(reviewed ? { reviewed } : {}) });

describe("missStatsById", () => {
  it("looks up each answered question's miss rate from the metrics", () => {
    const h = (id: string, correct: boolean) => ({ question: { id, question: id, concept: "x", difficulty: "easy" }, correct });
    const metrics = computeMetrics([
      { id: "p1", name: "A", score: 0, history: [h("q1", false), h("q2", true)] },
      { id: "p2", name: "B", score: 0, history: [h("q1", false), h("q2", false)] },
      { id: "p3", name: "C", score: 0, history: [h("q1", true)] },
    ]);
    const stats = missStatsById(metrics.questionStats);
    expect(stats.get("q1")).toEqual({ attempted: 3, percentMissed: 67 });
    expect(stats.get("q2")).toEqual({ attempted: 2, percentMissed: 50 });
    expect(stats.get("q3")).toBeUndefined();
  });

  it("copes with no metrics, and leaves out questions nobody answered", () => {
    expect(missStatsById(undefined).size).toBe(0);
    expect(missStatsById([{ id: "q1", attempted: 0, percentMissed: 0 } as any, null as any]).size).toBe(0);
  });
});

describe("missLabel and missLevel", () => {
  it("says the rate and how many answers it rests on", () => {
    expect(missLabel({ attempted: 10, percentMissed: 60 })).toBe("60% missed · 10 answers");
    expect(missLabel({ attempted: 1, percentMissed: 0 })).toBe("0% missed · 1 answer");
  });

  it("flags a question half the class missed", () => {
    expect(missLevel({ attempted: 4, percentMissed: 50 })).toBe("high");
    expect(missLevel({ attempted: 4, percentMissed: 49 })).toBe("medium");
    expect(missLevel({ attempted: 4, percentMissed: 25 })).toBe("medium");
    expect(missLevel({ attempted: 4, percentMissed: 24 })).toBe("low");
  });
});

describe("matchesReview and reviewedCount", () => {
  it("splits the bank into reviewed and needs review", () => {
    const bank = [q("a", true), q("b"), q("c", true), { id: "d", reviewed: false }];
    expect(bank.filter((x) => matchesReview(x, "reviewed")).map((x) => x.id)).toEqual(["a", "c"]);
    expect(bank.filter((x) => matchesReview(x, "needs-review")).map((x) => x.id)).toEqual(["b", "d"]);
    expect(bank.filter((x) => matchesReview(x, "all"))).toHaveLength(4);
    expect(reviewedCount(bank)).toBe(2);
  });
});

describe("sortBank", () => {
  const bank = [q("a"), q("b"), q("c"), q("d"), q("e")];
  const stats = new Map([
    ["b", { attempted: 4, percentMissed: 50 }],
    ["d", { attempted: 9, percentMissed: 80 }],
    ["e", { attempted: 10, percentMissed: 50 }],
  ]);

  it("keeps bank order by default, without changing the list it was given", () => {
    const out = sortBank(bank, "bank", stats);
    expect(out.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(out).not.toBe(bank);
  });

  it("puts the most missed first, more answers first on a tie, unanswered last in bank order", () => {
    expect(sortBank(bank, "most-missed", stats).map((x) => x.id)).toEqual(["d", "e", "b", "a", "c"]);
    expect(bank.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("is bank order when nothing has been answered", () => {
    expect(sortBank(bank, "most-missed", new Map()).map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
});
