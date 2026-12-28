import { describe, it, expect } from "vitest";
import { soloReview } from "../src/lib/solo-review";

const entry = (id: string, correct: boolean, extra: object = {}) => ({
  question: { id, question: `Question ${id}?` },
  correct,
  picked: correct ? "Right" : "Wrong",
  correctAnswer: "Right",
  explanation: `Because ${id}.`,
  ...extra,
});

describe("soloReview", () => {
  it("splits a round into missed and right, in the order asked", () => {
    const { missed, right } = soloReview([entry("a", true), entry("b", false), entry("c", false), entry("d", true)]);
    expect(missed.map((i) => i.id)).toEqual(["b", "c"]);
    expect(right.map((i) => i.id)).toEqual(["a", "d"]);
    expect(missed.map((i) => i.number)).toEqual([2, 3]);
  });

  it("carries what the learner chose, the right answer and why", () => {
    const { missed } = soloReview([entry("a", false)]);
    expect(missed[0]).toEqual({
      id: "a",
      number: 1,
      question: "Question a?",
      correct: false,
      picked: "Wrong",
      correctAnswer: "Right",
      explanation: "Because a.",
    });
  });

  it("uses the latest answer if a question appears twice, and keeps its first place", () => {
    const { missed, right } = soloReview([entry("a", false), entry("b", true), entry("a", true)]);
    expect(missed).toEqual([]);
    expect(right.map((i) => [i.id, i.number])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });

  it("copes with entries that have no reveal, and skips ones with no question", () => {
    const { missed, right } = soloReview([
      { question: { id: "a", question: "Bare?" }, correct: false },
      { question: null, correct: true },
      { question: { id: "c", question: "  " }, correct: true },
      entry("d", true, { explanation: "" }),
    ]);
    expect(missed).toEqual([
      { id: "a", number: 1, question: "Bare?", correct: false, picked: null, correctAnswer: null, explanation: null },
    ]);
    expect(right.map((i) => i.id)).toEqual(["d"]);
    expect(right[0].explanation).toBeNull();
  });

  it("is empty for an empty round", () => {
    expect(soloReview([])).toEqual({ missed: [], right: [] });
  });
});
