import { describe, it, expect } from "vitest";
import { accuracyOf, parseStatsBook, recordRound, type StatsBook } from "../src/lib/skill-stats";

const answer = (id: string, correct: boolean) => ({ question: { id }, correct });
const full = { retry: false, at: 1000 };

describe("recordRound", () => {
  it("records a first mission as both best and last", () => {
    const book = recordRound({}, "integrity", [answer("a", true), answer("b", false), answer("c", true)], full);
    expect(book.integrity.attempts).toBe(1);
    expect(book.integrity.last).toEqual({ correct: 2, total: 3, at: 1000 });
    expect(book.integrity.best).toEqual(book.integrity.last);
    expect(book.integrity.toReview).toEqual(["b"]);
  });

  it("keeps the best score when a later mission goes worse, and updates the last", () => {
    let book: StatsBook = recordRound({}, "integrity", [answer("a", true), answer("b", true)], full);
    book = recordRound(book, "integrity", [answer("a", false), answer("b", true)], { retry: false, at: 2000 });
    expect(book.integrity.attempts).toBe(2);
    expect(book.integrity.best).toEqual({ correct: 2, total: 2, at: 1000 });
    expect(book.integrity.last).toEqual({ correct: 1, total: 2, at: 2000 });
  });

  it("prefers the longer round when two scores are equally good", () => {
    let book: StatsBook = recordRound({}, "integrity", [answer("a", true)], full);
    book = recordRound(book, "integrity", [answer("a", true), answer("b", true), answer("c", true)], { retry: false, at: 2000 });
    expect(book.integrity.best).toEqual({ correct: 3, total: 3, at: 2000 });
  });

  it("takes a question off the review list once it is answered correctly", () => {
    let book: StatsBook = recordRound({}, "integrity", [answer("a", false), answer("b", false)], full);
    book = recordRound(book, "integrity", [answer("a", true)], { retry: true, at: 2000 });
    expect(book.integrity.toReview).toEqual(["b"]);
  });

  it("does not count a retry as a mission", () => {
    let book: StatsBook = recordRound({}, "integrity", [answer("a", false), answer("b", true)], full);
    book = recordRound(book, "integrity", [answer("a", true)], { retry: true, at: 2000 });
    expect(book.integrity.attempts).toBe(1);
    expect(book.integrity.best).toEqual({ correct: 1, total: 2, at: 1000 });
    expect(book.integrity.last).toEqual({ correct: 1, total: 2, at: 1000 });
  });

  it("keeps each skill's record separate, and leaves the old book unchanged", () => {
    const before: StatsBook = recordRound({}, "integrity", [answer("a", false)], full);
    const after = recordRound(before, "availability", [answer("x", true)], full);
    expect(after.integrity).toEqual(before.integrity);
    expect(before.availability).toBeUndefined();
    expect(after.availability.toReview).toEqual([]);
  });

  it("ignores an empty round", () => {
    const book: StatsBook = {};
    expect(recordRound(book, "integrity", [], full)).toBe(book);
  });
});

describe("accuracyOf", () => {
  it("gives a whole percentage", () => {
    expect(accuracyOf({ correct: 2, total: 3, at: 0 })).toBe(67);
    expect(accuracyOf({ correct: 0, total: 0, at: 0 })).toBe(0);
  });
});

describe("parseStatsBook", () => {
  it("returns what recordRound wrote", () => {
    const book = recordRound({}, "integrity", [answer("a", true), answer("b", false)], full);
    expect(parseStatsBook(JSON.parse(JSON.stringify(book)))).toEqual(book);
  });

  it("drops anything that is not in the expected shape", () => {
    expect(parseStatsBook(null)).toEqual({});
    expect(parseStatsBook("nope")).toEqual({});
    expect(parseStatsBook([1, 2])).toEqual({});
    expect(
      parseStatsBook({
        integrity: { attempts: -3, best: { correct: 9, total: 2, at: 1 }, last: "x", toReview: ["a", 7, null] },
        junk: 5,
      }),
    ).toEqual({ integrity: { attempts: 0, best: null, last: null, bestPoints: null, toReview: ["a"] } });
  });
});

describe("best points", () => {
  const round = [answer("a", true), answer("b", true)];

  it("keeps the highest points total from a full mission", () => {
    let book: StatsBook = recordRound({}, "integrity", round, { retry: false, at: 1, points: 900 });
    expect(book.integrity.bestPoints).toBe(900);
    book = recordRound(book, "integrity", round, { retry: false, at: 2, points: 400 });
    expect(book.integrity.bestPoints).toBe(900);
    book = recordRound(book, "integrity", round, { retry: false, at: 3, points: 1500 });
    expect(book.integrity.bestPoints).toBe(1500);
  });

  it("counts a mission that scored zero, and ignores a retry", () => {
    let book: StatsBook = recordRound({}, "integrity", round, { retry: false, at: 1, points: 0 });
    expect(book.integrity.bestPoints).toBe(0);
    book = recordRound(book, "integrity", round, { retry: true, at: 2, points: 5000 });
    expect(book.integrity.bestPoints).toBe(0);
  });

  it("is empty when no points were given, and for records saved before points were kept", () => {
    expect(recordRound({}, "integrity", round, full).integrity.bestPoints).toBeNull();
    const old = parseStatsBook({ integrity: { attempts: 1, best: null, last: null, toReview: [] } });
    expect(old.integrity.bestPoints).toBeNull();
    expect(recordRound(old, "integrity", round, { retry: false, at: 5, points: 300 }).integrity.bestPoints).toBe(300);
  });

  it("drops a saved value that is not a sensible number", () => {
    for (const bad of [-5, "900", NaN, null, {}]) {
      expect(parseStatsBook({ integrity: { attempts: 1, toReview: [], bestPoints: bad } }).integrity.bestPoints).toBeNull();
    }
    expect(parseStatsBook({ integrity: { attempts: 1, toReview: [], bestPoints: 1200 } }).integrity.bestPoints).toBe(1200);
  });
});
