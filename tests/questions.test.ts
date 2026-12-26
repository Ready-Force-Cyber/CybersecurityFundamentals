import { describe, it, expect } from "vitest";
import {
  selectConceptQuestions,
  mergeNewBuiltIns,
  ORIGINAL_BUILT_IN_IDS,
  reconcileBank,
  selectSoloQuestions,
  difficultyAvailability,
  SOLO_DIFFICULTIES,
} from "../src/lib/questions";
import type { Question, ConceptId } from "../src/constants";
import { CYBER_QUESTIONS } from "../src/server-data/question-bank";
import { CONCEPTS } from "../src/components/SoloMap";

const CONCEPT_IDS = CONCEPTS.map((c) => c.id);

describe("question bank integrity", () => {
  it("tags every question with a known concept", () => {
    for (const q of CYBER_QUESTIONS) {
      expect(CONCEPT_IDS, `question ${q.id} has an unknown concept`).toContain(q.concept);
    }
  });

  it("covers every concept in the campaign", () => {
    for (const id of CONCEPT_IDS) {
      const forConcept = CYBER_QUESTIONS.filter((q) => q.concept === id);
      expect(forConcept.length, `concept ${id} has no questions`).toBeGreaterThan(0);
    }
  });

  it("gives every skill at least three questions at every level", () => {
    for (const id of CONCEPT_IDS) {
      for (const difficulty of ["easy", "medium", "hard"] as const) {
        const count = CYBER_QUESTIONS.filter((q) => q.concept === id && q.difficulty === difficulty).length;
        expect(count, `${id} has ${count} ${difficulty} questions`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("writes four different options, one of them the answer, for every question", () => {
    for (const q of CYBER_QUESTIONS) {
      expect(q.options, `question ${q.id}`).toHaveLength(4);
      expect(new Set(q.options).size, `question ${q.id} repeats an option`).toBe(4);
      expect(q.options, `question ${q.id}`).toContain(q.correctAnswer);
      expect(q.explanation.trim(), `question ${q.id} has no explanation`).not.toBe("");
    }
  });

  it("uses unique question ids", () => {
    const ids = CYBER_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("selectConceptQuestions", () => {
  it("returns only the questions for the requested concept", () => {
    for (const id of CONCEPT_IDS) {
      const selected = selectConceptQuestions(CYBER_QUESTIONS, id);
      expect(selected.length).toBeGreaterThan(0);
      expect(selected.every((q) => q.concept === id)).toBe(true);
    }
  });

  it("returns an empty list for a null or unknown concept", () => {
    expect(selectConceptQuestions(CYBER_QUESTIONS, null)).toEqual([]);
    expect(selectConceptQuestions(CYBER_QUESTIONS, "not_a_concept")).toEqual([]);
  });

  it("partitions the bank: every question belongs to exactly one concept", () => {
    const total = CONCEPT_IDS.reduce(
      (sum, id) => sum + selectConceptQuestions(CYBER_QUESTIONS, id).length,
      0,
    );
    expect(total).toBe(CYBER_QUESTIONS.length);
  });

  // This is the regression the old positional slice (`conceptIdx * 3`) failed:
  // adding a question to an early concept shifted every later concept's window.
  it("is unaffected by adding a question to a different concept", () => {
    const before = selectConceptQuestions(CYBER_QUESTIONS, "authentication");

    const extra: Question = {
      id: "extra-1",
      concept: "art_of_defending" as ConceptId,
      type: "mcq",
      question: "A newly added defense question?",
      options: ["a", "b"],
      correctAnswer: "a",
      explanation: "Because.",
      difficulty: "easy",
    };
    const grownBank = [...CYBER_QUESTIONS, extra];

    // The unrelated concept is untouched...
    expect(selectConceptQuestions(grownBank, "authentication")).toEqual(before);
    // ...and the edited concept picks the new question up.
    const defending = selectConceptQuestions(grownBank, "art_of_defending");
    expect(defending).toHaveLength(
      selectConceptQuestions(CYBER_QUESTIONS, "art_of_defending").length + 1,
    );
    expect(defending.map((q) => q.id)).toContain("extra-1");
  });

  it("handles a concept whose questions are non-contiguous in the bank", () => {
    // Interleave two concepts to prove ordering in the array does not matter.
    const bank = [
      { ...CYBER_QUESTIONS[0], id: "a1", concept: "integrity" as ConceptId },
      { ...CYBER_QUESTIONS[0], id: "b1", concept: "availability" as ConceptId },
      { ...CYBER_QUESTIONS[0], id: "a2", concept: "integrity" as ConceptId },
    ];
    expect(selectConceptQuestions(bank, "integrity").map((q) => q.id)).toEqual(["a1", "a2"]);
    expect(selectConceptQuestions(bank, "availability").map((q) => q.id)).toEqual(["b1"]);
  });
});

describe("selectSoloQuestions", () => {
  it("returns a single concept's questions when given a concept id", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: "integrity",
      difficulty: "all",
    });
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.every((q) => q.concept === "integrity")).toBe(true);
  });

  it("draws from every concept for an all-topics round", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: null,
      difficulty: "all",
    });
    expect(picked).toHaveLength(CYBER_QUESTIONS.length);
    expect(new Set(picked.map((q) => q.concept)).size).toBe(CONCEPT_IDS.length);
  });

  it("filters by difficulty", () => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      const picked = selectSoloQuestions(CYBER_QUESTIONS, { conceptId: null, difficulty });
      expect(picked.length).toBeGreaterThan(0);
      expect(picked.every((q) => q.difficulty === difficulty)).toBe(true);
    }
  });

  it("combines concept and difficulty filters", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: "authentication",
      difficulty: "easy",
    });
    expect(picked.every((q) => q.concept === "authentication" && q.difficulty === "easy")).toBe(true);
  });

  it("caps the round when a limit is given", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: null,
      difficulty: "all",
      limit: 3,
    });
    expect(picked).toHaveLength(3);
  });

  it("puts every skill in a capped all-topics round, whatever the bank order", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, { conceptId: null, difficulty: "all", limit: 10 });
    expect(picked).toHaveLength(10);
    const perSkill = CONCEPT_IDS.map((id) => picked.filter((q) => q.concept === id).length);
    expect(perSkill).toEqual([2, 2, 2, 2, 2]);
    expect(new Set(picked.map((q) => q.id)).size).toBe(10);
  });

  it("draws a different capped round when given randomness, still covering every skill", () => {
    let n = 0;
    const rng = () => ((n += 0.37) % 1);
    const plain = selectSoloQuestions(CYBER_QUESTIONS, { conceptId: null, difficulty: "all", limit: 10 });
    const mixed = selectSoloQuestions(CYBER_QUESTIONS, { conceptId: null, difficulty: "all", limit: 10, rng });
    expect(mixed).toHaveLength(10);
    expect(new Set(mixed.map((q) => q.concept)).size).toBe(CONCEPT_IDS.length);
    expect(mixed.map((q) => q.id)).not.toEqual(plain.map((q) => q.id));
  });

  it("runs a skill's mission from easy to hard", () => {
    for (const id of CONCEPT_IDS) {
      const levels = selectSoloQuestions(CYBER_QUESTIONS, { conceptId: id, difficulty: "all" }).map((q) => q.difficulty);
      const rank = { easy: 0, medium: 1, hard: 2 } as const;
      expect([...levels].sort((a, b) => rank[a] - rank[b])).toEqual(levels);
    }
  });

  it("ignores a limit larger than the pool", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: "integrity",
      difficulty: "all",
      limit: 99,
    });
    expect(picked.length).toBeLessThanOrEqual(CYBER_QUESTIONS.length);
    expect(picked.every((q) => q.concept === "integrity")).toBe(true);
  });

  // The bank is small, so a concept+difficulty combination can legitimately
  // be empty. It must return [] rather than silently falling back.
  it("returns an empty list when no question matches", () => {
    const picked = selectSoloQuestions(CYBER_QUESTIONS, {
      conceptId: "not_a_concept",
      difficulty: "hard",
    });
    expect(picked).toEqual([]);
  });
});

describe("difficultyAvailability", () => {
  it("reports a count for every difficulty option", () => {
    const counts = difficultyAvailability(CYBER_QUESTIONS, null);
    for (const level of SOLO_DIFFICULTIES) {
      expect(typeof counts[level]).toBe("number");
    }
  });

  it("counts 'all' as the size of the whole bank", () => {
    expect(difficultyAvailability(CYBER_QUESTIONS, null).all).toBe(CYBER_QUESTIONS.length);
  });

  it("splits the bank across the three difficulties", () => {
    const c = difficultyAvailability(CYBER_QUESTIONS, null);
    expect(c.easy + c.medium + c.hard).toBe(c.all);
  });

  it("scopes counts to a concept", () => {
    const counts = difficultyAvailability(CYBER_QUESTIONS, "integrity");
    const total = CYBER_QUESTIONS.filter((q) => q.concept === "integrity").length;
    expect(counts.all).toBe(total);
    expect(counts.easy + counts.medium + counts.hard).toBe(total);
  });

  it("reports zero for a concept with no questions", () => {
    const counts = difficultyAvailability(CYBER_QUESTIONS, "not_a_concept");
    expect(counts).toEqual({ all: 0, easy: 0, medium: 0, hard: 0 });
  });
});

describe("reconcileBank", () => {
  // Reproduces the production fault: GlobalDO was serving a bank saved before
  // questions carried a `concept`, so concept filtering, the standards report
  // and item analysis all had nothing to group by.
  const stale = CYBER_QUESTIONS.map(({ concept, standards, ...rest }) => rest as any);

  it("detects and repairs a bank saved before the concept field existed", () => {
    expect(stale.every((q: any) => q.concept === undefined)).toBe(true);

    const { questions, repaired } = reconcileBank(stale, CYBER_QUESTIONS);
    expect(repaired).toBe(true);
    expect(questions.every((q) => !!q.concept)).toBe(true);
  });

  it("restores concept filtering for every concept after repair", () => {
    // Before: the stale bank yields nothing for any concept.
    for (const id of CONCEPT_IDS) {
      expect(selectConceptQuestions(stale, id)).toHaveLength(0);
    }
    // After: each concept serves its own questions again.
    const { questions } = reconcileBank(stale, CYBER_QUESTIONS);
    for (const id of CONCEPT_IDS) {
      expect(selectConceptQuestions(questions, id).length).toBeGreaterThan(0);
    }
  });

  it("reports no repair needed for an already-current bank", () => {
    const { questions, repaired } = reconcileBank(CYBER_QUESTIONS, CYBER_QUESTIONS);
    expect(repaired).toBe(false);
    expect(questions).toEqual(CYBER_QUESTIONS);
  });

  it("preserves instructor edits while patching metadata", () => {
    const edited = stale.map((q: any) =>
      q.id === "1" ? { ...q, question: "My reworded question", explanation: "My explanation" } : q,
    );
    const { questions } = reconcileBank(edited, CYBER_QUESTIONS);
    const first = questions.find((q) => q.id === "1")!;
    expect(first.question).toBe("My reworded question");
    expect(first.explanation).toBe("My explanation");
    expect(first.concept).toBe(CYBER_QUESTIONS.find((q) => q.id === "1")!.concept);
  });

  it("passes through custom questions that have no built-in counterpart", () => {
    const custom = { id: "custom-1", type: "mcq", question: "Mine?", correctAnswer: "a", explanation: "", difficulty: "easy" };
    const { questions } = reconcileBank([...stale, custom], CYBER_QUESTIONS);
    expect(questions.find((q) => q.id === "custom-1")).toMatchObject({ id: "custom-1", question: "Mine?" });
  });

  it("falls back to the built-in bank for anything that is not an array", () => {
    for (const bad of [null, undefined, "nope", 42, {}]) {
      const { questions, repaired } = reconcileBank(bad, CYBER_QUESTIONS);
      expect(questions).toEqual(CYBER_QUESTIONS);
      expect(repaired).toBe(false);
    }
  });
});

describe("mergeNewBuiltIns", () => {
  const original = CYBER_QUESTIONS.filter((q) => ORIGINAL_BUILT_IN_IDS.includes(q.id));
  const custom = { ...CYBER_QUESTIONS[0], id: "q-custom01", question: "An instructor's own question?" };

  it("adds the new built-in questions to a bank saved before they existed", () => {
    const stored = [...original, custom];
    const merged = mergeNewBuiltIns(stored, CYBER_QUESTIONS, undefined);
    expect(merged.added).toBe(CYBER_QUESTIONS.length - original.length);
    expect(merged.questions).toHaveLength(CYBER_QUESTIONS.length + 1);
    // The instructor's edits come first and are untouched.
    expect(merged.questions.slice(0, stored.length)).toEqual(stored);
    expect(new Set(merged.questions.map((q) => q.id)).size).toBe(merged.questions.length);
  });

  it("does not bring back an original question the instructor removed", () => {
    const stored = original.filter((q) => q.id !== "3");
    const merged = mergeNewBuiltIns(stored, CYBER_QUESTIONS, undefined);
    expect(merged.questions.some((q) => q.id === "3")).toBe(false);
  });

  it("adds nothing the second time, even if a new question was then removed", () => {
    const first = mergeNewBuiltIns(original, CYBER_QUESTIONS, undefined);
    const trimmed = first.questions.filter((q) => q.id !== "20");
    const second = mergeNewBuiltIns(trimmed, CYBER_QUESTIONS, first.offered);
    expect(second.added).toBe(0);
    expect(second.questions).toBe(trimmed);
  });

  it("leaves a bank that already has every built-in question alone", () => {
    const merged = mergeNewBuiltIns(CYBER_QUESTIONS, CYBER_QUESTIONS, undefined);
    expect(merged.added).toBe(0);
    expect(merged.questions).toBe(CYBER_QUESTIONS);
  });
});
