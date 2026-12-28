import { describe, it, expect } from "vitest";
import {
  CAMPAIGN_PASS_THRESHOLD,
  hasPassedConcept,
  getMissedQuestions,
  nextConceptId,
  roundGoals,
  goalSentence,
  roundOutcome,
  type LevelProgress,
  type AttemptEntry,
} from "../src/lib/campaign";
import type { Question, ConceptId } from "../src/constants";
import { CONCEPTS } from "../src/components/SoloMap";

function q(id: string): Question {
  return {
    id,
    concept: "integrity" as ConceptId,
    type: "mcq",
    question: `Question ${id}`,
    options: ["a", "b"],
    correctAnswer: "a",
    explanation: "because",
    difficulty: "easy",
  };
}

const attempt = (id: string, correct: boolean): AttemptEntry => ({
  question: q(id),
  correct,
  timeTaken: 3,
});

describe("hasPassedConcept", () => {
  it("passes at or above the threshold", () => {
    expect(hasPassedConcept(CAMPAIGN_PASS_THRESHOLD)).toBe(true);
    expect(hasPassedConcept(100)).toBe(true);
  });

  it("fails below the threshold", () => {
    expect(hasPassedConcept(CAMPAIGN_PASS_THRESHOLD - 1)).toBe(false);
    expect(hasPassedConcept(0)).toBe(false);
  });

  // The old gate was accuracy === 100, so 2/3 locked the learner out.
  it("no longer requires a perfect score", () => {
    expect(hasPassedConcept(80)).toBe(true);
    // 2 of 3 is 67%, still short — but 4 of 5 (80%) now passes.
    expect(hasPassedConcept(67)).toBe(false);
  });
});

describe("getMissedQuestions", () => {
  it("returns only the incorrect questions", () => {
    const history = [attempt("1", true), attempt("2", false), attempt("3", false)];
    expect(getMissedQuestions(history).map((x) => x.id)).toEqual(["2", "3"]);
  });

  it("returns an empty list for a perfect attempt", () => {
    expect(getMissedQuestions([attempt("1", true), attempt("2", true)])).toEqual([]);
  });

  it("handles an empty history", () => {
    expect(getMissedQuestions([])).toEqual([]);
  });

  it("preserves the original order", () => {
    const history = [attempt("3", false), attempt("1", false), attempt("2", false)];
    expect(getMissedQuestions(history).map((x) => x.id)).toEqual(["3", "1", "2"]);
  });

  // A retry round can itself be re-missed; the set must not accumulate dupes.
  it("de-duplicates a question missed more than once", () => {
    const history = [attempt("1", false), attempt("1", false), attempt("2", false)];
    expect(getMissedQuestions(history).map((x) => x.id)).toEqual(["1", "2"]);
  });

  it("returns whole question objects so a retry round can replay them", () => {
    const [missed] = getMissedQuestions([attempt("7", false)]);
    expect(missed).toMatchObject({ id: "7", correctAnswer: "a", explanation: "because" });
  });
});

describe("nextConceptId", () => {
  it("returns the following concept in the path", () => {
    expect(nextConceptId(CONCEPTS, CONCEPTS[0].id)).toBe(CONCEPTS[1].id);
  });

  it("returns null for the final concept", () => {
    expect(nextConceptId(CONCEPTS, CONCEPTS[CONCEPTS.length - 1].id)).toBeNull();
  });

  it("returns null for unknown or missing ids", () => {
    expect(nextConceptId(CONCEPTS, "not_a_concept")).toBeNull();
    expect(nextConceptId(CONCEPTS, null)).toBeNull();
  });

  it("walks the whole path without gaps", () => {
    const visited = [CONCEPTS[0].id];
    let cur: string | null = CONCEPTS[0].id;
    while ((cur = nextConceptId(CONCEPTS, cur))) visited.push(cur);
    expect(visited).toEqual(CONCEPTS.map((c) => c.id));
  });
});

// ---------------------------------------------------------------------------
// Level-by-level skill progress
// ---------------------------------------------------------------------------
import { skillProgress, correctQuestionIds, nextLevelToPlay, estimateMinutes } from "../src/lib/campaign";

type BankItem = { id: string; concept: ConceptId; difficulty: "easy" | "medium" | "hard" };
const item = (id: string, difficulty: BankItem["difficulty"], concept = "integrity"): BankItem => ({
  id,
  concept: concept as ConceptId,
  difficulty,
});
/** One question per level, like the built-in bank. */
const THIN = [item("e1", "easy"), item("m1", "medium"), item("h1", "hard"), item("x", "easy", "availability")];

describe("skillProgress", () => {
  it("starts with nothing earned", () => {
    const p = skillProgress(THIN, "integrity", []);
    expect(p.available).toBe(3);
    expect(p.earnedCount).toBe(0);
    expect(p.complete).toBe(false);
  });

  it("one right answer earns one level, not the skill", () => {
    const p = skillProgress(THIN, "integrity", ["e1"]);
    expect(p.levels.easy.earned).toBe(true);
    expect(p.levels.medium.earned).toBe(false);
    expect(p.earnedCount).toBe(1);
    expect(p.complete).toBe(false);
  });

  it("is complete only when every level is earned, however the learner got there", () => {
    expect(skillProgress(THIN, "integrity", ["e1", "m1"]).complete).toBe(false);
    expect(skillProgress(THIN, "integrity", new Set(["h1", "e1", "m1"])).complete).toBe(true);
  });

  it("ignores questions from other skills and unknown ids", () => {
    const p = skillProgress(THIN, "integrity", ["x", "nope"]);
    expect(p.earnedCount).toBe(0);
  });

  it("needs 80% of a level's questions, rounded up", () => {
    const five = ["a", "b", "c", "d", "e"].map((id) => item(id, "easy"));
    expect(skillProgress(five, "integrity", ["a", "b", "c"]).levels.easy).toMatchObject({ total: 5, needed: 4, earned: false });
    expect(skillProgress(five, "integrity", ["a", "b", "c", "d"]).levels.easy.earned).toBe(true);
  });

  it("skips levels with no questions, and never completes an empty skill", () => {
    const easyOnly = [item("a", "easy")];
    const p = skillProgress(easyOnly, "integrity", ["a"]);
    expect(p.available).toBe(1);
    expect(p.levels.hard).toMatchObject({ total: 0, earned: false });
    expect(p.complete).toBe(true);
    expect(skillProgress([], "integrity", ["a"]).complete).toBe(false);
  });
});

describe("correctQuestionIds", () => {
  it("lists each correctly answered question once", () => {
    expect(correctQuestionIds([attempt("a", true), attempt("b", false), attempt("a", true)])).toEqual(["a"]);
  });
});

describe("nextLevelToPlay", () => {
  it("stays on a mixed round until the skill is complete", () => {
    expect(nextLevelToPlay(skillProgress(THIN, "integrity", ["e1"]), "all")).toBe("all");
    expect(nextLevelToPlay(skillProgress(THIN, "integrity", ["e1", "m1", "h1"]), "all")).toBeNull();
  });

  it("stays on the chosen level while it still earns something", () => {
    expect(nextLevelToPlay(skillProgress(THIN, "integrity", ["e1"]), "hard")).toBe("hard");
  });

  it("moves to the first unearned level once the chosen one is earned", () => {
    expect(nextLevelToPlay(skillProgress(THIN, "integrity", ["e1"]), "easy")).toBe("medium");
    expect(nextLevelToPlay(skillProgress(THIN, "integrity", ["e1", "m1"]), "easy")).toBe("hard");
  });
});

describe("estimateMinutes", () => {
  it("is never under a minute and grows with the round", () => {
    expect(estimateMinutes(1)).toBe(1);
    expect(estimateMinutes(3)).toBe(2);
    expect(estimateMinutes(10)).toBe(8);
  });
});

import { asComplete, missionSize } from "../src/lib/campaign";

describe("asComplete", () => {
  it("shows every level the skill has as earned", () => {
    const p = asComplete(skillProgress(THIN, "integrity", []));
    expect(p.complete).toBe(true);
    expect(p.earnedCount).toBe(3);
    expect(p.levels.easy.earned && p.levels.medium.earned && p.levels.hard.earned).toBe(true);
  });

  it("does not invent levels the skill has no questions for", () => {
    const p = asComplete(skillProgress([item("a", "easy")], "integrity", []));
    expect(p.levels.hard.earned).toBe(false);
    expect(p.earnedCount).toBe(1);
  });
});

describe("missionSize", () => {
  it("counts one level, or every level for a mixed mission", () => {
    const p = skillProgress([...THIN, item("e2", "easy")], "integrity", []);
    expect(missionSize(p, "easy")).toBe(2);
    expect(missionSize(p, "hard")).toBe(1);
    expect(missionSize(p, "all")).toBe(4);
  });
});

describe("roundGoals and goalSentence", () => {
  const level = (mastered: number, total = 3): LevelProgress => {
    const needed = Math.ceil((total * 80) / 100);
    return { total, mastered, needed, earned: total > 0 && mastered >= needed };
  };
  const fresh = { easy: level(0), medium: level(0), hard: level(0) };
  const easyRound = [
    { id: "e1", difficulty: "easy" },
    { id: "e2", difficulty: "easy" },
    { id: "e3", difficulty: "easy" },
  ];
  const label = (l: string) => l[0].toUpperCase() + l.slice(1);
  const say = (...args: Parameters<typeof roundGoals>) => goalSentence(roundGoals(...args), label);

  it("only lists the levels the round plays", () => {
    expect(roundGoals(fresh, [], easyRound, []).map((g) => g.level)).toEqual(["easy"]);
  });

  it("states the goal at the start, counts down, and announces the level when earned", () => {
    expect(say(fresh, [], easyRound, [])).toBe("Get 3 right to earn the Easy level.");
    expect(say(fresh, [], easyRound, [true])).toBe("Get 2 more right to earn the Easy level.");
    expect(say(fresh, [], easyRound, [true, true, true])).toBe("Easy level earned!");
  });

  it("says so when a miss puts the level out of reach this round", () => {
    const goals = roundGoals(fresh, [], easyRound, [false]);
    expect(goals[0].reachable).toBe(false);
    expect(goalSentence(goals, label)).toMatch(/^You need 3 right to earn the Easy level\./);
  });

  it("counts questions answered correctly in earlier rounds, and never twice", () => {
    const before = { ...fresh, easy: level(2) };
    // e1 and e2 were right before; only e3 can add to the count.
    expect(say(before, ["e1", "e2"], easyRound, [])).toBe("Get 1 more right to earn the Easy level.");
    expect(roundGoals(before, ["e1", "e2"], easyRound, [true, true])[0].mastered).toBe(2);
    // Missing an already-mastered question does not put the level out of reach.
    expect(roundGoals(before, ["e1", "e2"], easyRound, [false])[0].reachable).toBe(true);
    expect(say(before, ["e1", "e2"], easyRound, [false, true, true])).toBe("Easy level earned!");
  });

  it("calls a round on an already-earned level practice", () => {
    const before = { ...fresh, easy: { ...level(3) } };
    expect(say(before, ["e1", "e2", "e3"], easyRound, [])).toMatch(/already earned the Easy level/);
  });

  it("gives one general line for a round across several levels", () => {
    const mixed = [...easyRound, { id: "m1", difficulty: "medium" }, { id: "h1", difficulty: "hard" }];
    const goals = roundGoals(fresh, [], mixed, [true, true, true]);
    expect(goals.map((g) => g.earned)).toEqual([true, false, false]);
    expect(goalSentence(goals, label)).toMatch(/Earn every level to complete the skill/);
  });

  it("has nothing to say when the round earns nothing", () => {
    expect(goalSentence([], label)).toBeNull();
  });
});

// What a finished round has to show for itself. Confetti is for something
// earned, so a round with most answers wrong ends quietly.
describe("roundOutcome", () => {
  const level = (mastered: number, total = 3): LevelProgress => ({
    total,
    mastered,
    needed: Math.ceil((total * CAMPAIGN_PASS_THRESHOLD) / 100),
    earned: total > 0 && mastered >= Math.ceil((total * CAMPAIGN_PASS_THRESHOLD) / 100),
  });
  const levels = (easy: number, medium: number, hard: number) => ({
    easy: level(easy),
    medium: level(medium),
    hard: level(hard),
  });
  const round = (difficulty: string, ...marks: boolean[]) => marks.map((correct) => ({ question: { difficulty }, correct }));

  it("counts the answers and names the levels played, easiest first", () => {
    const out = roundOutcome({ history: [...round("hard", true, false), ...round("easy", true)] });
    expect(out).toMatchObject({ correct: 2, total: 3, levelsPlayed: ["easy", "hard"] });
  });

  it("does not celebrate a round that earned nothing", () => {
    const out = roundOutcome({
      history: round("hard", true, false, false),
      before: levels(3, 3, 0),
      after: levels(3, 3, 1),
      points: 500,
      previousBest: null,
    });
    expect(out.newLevels).toEqual([]);
    expect(out.newBest).toBe(false);
    expect(out.celebrate).toBe(false);
  });

  it("celebrates a level earned by this round, and only that level", () => {
    const out = roundOutcome({
      history: round("hard", true, true, true),
      before: levels(3, 3, 0),
      after: levels(3, 3, 3),
    });
    expect(out.newLevels).toEqual(["hard"]);
    expect(out.celebrate).toBe(true);
  });

  it("celebrates a level finished off by a retry, even with one answer in the round", () => {
    const out = roundOutcome({ history: round("easy", true), before: levels(2, 0, 0), after: levels(3, 0, 0) });
    expect(out.newLevels).toEqual(["easy"]);
    expect(out.celebrate).toBe(true);
  });

  it("celebrates a new best, but not a first score or an equal one", () => {
    const history = round("easy", true, false, false);
    const base = { history, before: levels(3, 0, 0), after: levels(3, 0, 0) };
    expect(roundOutcome({ ...base, points: 900, previousBest: 800 })).toMatchObject({ newBest: true, celebrate: true });
    expect(roundOutcome({ ...base, points: 800, previousBest: 800 })).toMatchObject({ newBest: false, celebrate: false });
    expect(roundOutcome({ ...base, points: 900, previousBest: null })).toMatchObject({ newBest: false, celebrate: false });
    expect(roundOutcome({ ...base, points: null, previousBest: 100 })).toMatchObject({ newBest: false, celebrate: false });
  });

  it("celebrates a round at or above the pass mark when there are no levels to earn", () => {
    expect(roundOutcome({ history: round("easy", true, true, true, true, false) }).celebrate).toBe(true);
    expect(roundOutcome({ history: round("easy", true, true, true, false, false) }).celebrate).toBe(false);
  });

  it("has nothing to celebrate in an empty round", () => {
    expect(roundOutcome({ history: [] })).toEqual({
      correct: 0,
      total: 0,
      levelsPlayed: [],
      newLevels: [],
      newBest: false,
      celebrate: false,
    });
  });
});
