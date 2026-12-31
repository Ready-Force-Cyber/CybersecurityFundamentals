import { describe, it, expect } from "vitest";
import { classProgress, progressLabel, setupSummary, timeAdvice } from "../src/lib/hosting";

describe("setupSummary", () => {
  it("describes each format in one line", () => {
    expect(setupSummary({ mode: "quiz", difficulty: "all", questionCount: 10, timePerQuestion: 20 })).toBe(
      "Live Quiz · Mixed · 10 questions · 20s each",
    );
    expect(setupSummary({ mode: "quiz", difficulty: "hard", questionCount: 1, timePerQuestion: 0 })).toBe(
      "Live Quiz · Hard · 1 question · untimed",
    );
    expect(setupSummary({ mode: "gameshow", difficulty: "easy", teamCount: 3, questionCount: 10 })).toBe(
      "Game Show · Easy · 3 teams",
    );
    expect(setupSummary({ mode: "closecall", questionCount: 8, difficulty: "all" })).toBe("Close Call · 8 rounds");
    expect(setupSummary({})).toBe("Live Quiz · Mixed");
  });
});

describe("timeAdvice", () => {
  it("says the limit is enough when every question fits", () => {
    const a = timeAdvice(10, 20, 5);
    expect(a.enough).toBe(true);
    expect(a.text).toBe("10 questions × 20s is 4 minutes at most, so 5 minutes is enough.");
    expect(timeAdvice(10, 30, 5).enough).toBe(true); // exactly 5 minutes
  });

  it("warns when a slow student would be cut off", () => {
    const a = timeAdvice(20, 60, 10);
    expect(a.enough).toBe(false);
    expect(a.text).toMatch(/^20 questions × 60s is 20 minutes at most\. 10 minutes may cut/);
    expect(timeAdvice(5, 20, 1).enough).toBe(false);
  });

  it("handles short and untimed sessions", () => {
    expect(timeAdvice(5, 10, 1).text).toBe("5 questions × 10s is 50 seconds at most, so 1 minute is enough.");
    const u = timeAdvice(10, 0, 15);
    expect(u.enough).toBe(true);
    expect(u.text).toMatch(/ends after 15 minutes/);
  });
});

describe("classProgress", () => {
  it("counts who has finished and how far the class is", () => {
    const p = classProgress([{ answered: 10 }, { answered: 5 }, { answered: 0 }, {}], 10);
    expect(p).toEqual({ players: 4, finished: 1, allFinished: false, percent: 38 });
  });

  it("knows when everyone is done, and never with an empty room", () => {
    expect(classProgress([{ answered: 10 }, { answered: 12 }], 10)).toEqual({
      players: 2, finished: 2, allFinished: true, percent: 100,
    });
    expect(classProgress([], 10).allFinished).toBe(false);
    expect(classProgress([{ answered: 3 }], 0).allFinished).toBe(false);
  });
});

describe("progressLabel", () => {
  it("names a student's place", () => {
    expect(progressLabel(0, 10)).toBe("Not started");
    expect(progressLabel(undefined, 10)).toBe("Not started");
    expect(progressLabel(6, 10)).toBe("6 of 10");
    expect(progressLabel(10, 10)).toBe("Finished");
    expect(progressLabel(11, 10)).toBe("Finished");
  });
});
