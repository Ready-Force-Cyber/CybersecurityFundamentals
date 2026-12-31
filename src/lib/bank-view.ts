import type { Question } from "../constants";
import type { QuestionStat } from "./metrics";

// How the Question Bank list is narrowed and ordered: by review mark, and by
// how often a class missed each question.

export type ReviewFilter = "all" | "needs-review" | "reviewed";
export type BankSort = "bank" | "most-missed";

/** How a class did on one question, from the sessions still on record. */
export interface MissStat {
  attempted: number;
  /** 0-100, rounded. */
  percentMissed: number;
}

/** Look up each question's miss rate by id. Questions nobody answered are left out. */
export function missStatsById(stats: readonly QuestionStat[] | undefined): Map<string, MissStat> {
  const out = new Map<string, MissStat>();
  for (const s of stats ?? []) {
    if (!s || typeof s.id !== "string" || !(s.attempted > 0)) continue;
    out.set(s.id, { attempted: s.attempted, percentMissed: s.percentMissed });
  }
  return out;
}

/** "60% missed · 10 answers" */
export function missLabel(stat: MissStat): string {
  return `${stat.percentMissed}% missed · ${stat.attempted} answer${stat.attempted === 1 ? "" : "s"}`;
}

/** How loudly to show a miss rate. Half the class or more missing it stands out. */
export function missLevel(stat: MissStat): "high" | "medium" | "low" {
  return stat.percentMissed >= 50 ? "high" : stat.percentMissed >= 25 ? "medium" : "low";
}

export function matchesReview(q: Pick<Question, "reviewed">, filter: ReviewFilter): boolean {
  if (filter === "reviewed") return q.reviewed === true;
  if (filter === "needs-review") return q.reviewed !== true;
  return true;
}

/**
 * Order the list. "Most missed" puts answered questions first, highest miss
 * rate first (more answers breaks a tie), and leaves the rest in bank order.
 */
export function sortBank<T extends { id: string }>(
  questions: readonly T[],
  sort: BankSort,
  stats: Map<string, MissStat>,
): T[] {
  if (sort !== "most-missed") return [...questions];
  return questions
    .map((q, index) => ({ q, index, stat: stats.get(q.id) }))
    .sort((a, b) => {
      if (!a.stat || !b.stat) return a.stat ? -1 : b.stat ? 1 : a.index - b.index;
      return (
        b.stat.percentMissed - a.stat.percentMissed || b.stat.attempted - a.stat.attempted || a.index - b.index
      );
    })
    .map((x) => x.q);
}

/** How many questions carry the reviewed mark. */
export function reviewedCount(questions: readonly Pick<Question, "reviewed">[]): number {
  return questions.filter((q) => q.reviewed === true).length;
}
