// How a learner has done on each skill: their best and latest missions, and
// the questions they still need to review. Kept in the learner's own browser,
// like the rest of their solo progress; nothing here is sent to the server.

export interface RoundScore {
  correct: number;
  total: number;
  /** When the round finished, in milliseconds since 1970. */
  at: number;
}

export interface SkillStats {
  /** Full missions played (retries of missed questions are not counted). */
  attempts: number;
  best: RoundScore | null;
  last: RoundScore | null;
  /** The most game-show points scored in one full mission, if any was scored. */
  bestPoints: number | null;
  /** Ids of questions last answered wrongly and not yet put right. */
  toReview: string[];
}

export type StatsBook = Record<string, SkillStats>;

export const EMPTY_STATS: SkillStats = { attempts: 0, best: null, last: null, bestPoints: null, toReview: [] };

interface Answered {
  question: { id: string };
  correct: boolean;
}

export const accuracyOf = (score: RoundScore): number =>
  score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0;

/** A higher share right wins; on a tie, the longer round does. */
function better(a: RoundScore, b: RoundScore | null): boolean {
  if (!b) return true;
  const left = a.correct * b.total;
  const right = b.correct * a.total;
  return left > right || (left === right && a.total > b.total);
}

/**
 * Add one finished round to a skill's record and return the new book.
 *
 * Every round updates the review list: a wrong answer adds its question, a
 * right answer takes it off. Only a full mission counts toward attempts, best,
 * last and best points. A retry of missed questions is too short to be a fair
 * score.
 */
export function recordRound(
  book: StatsBook,
  conceptId: string,
  history: Answered[],
  opts: { retry: boolean; at: number; points?: number },
): StatsBook {
  if (history.length === 0) return book;
  const current = book[conceptId] ?? EMPTY_STATS;

  const review = new Set(current.toReview);
  for (const entry of history) {
    const id = entry.question?.id;
    if (!id) continue;
    if (entry.correct) review.delete(id);
    else review.add(id);
  }

  const next: SkillStats = { ...current, bestPoints: current.bestPoints ?? null, toReview: [...review] };
  if (!opts.retry) {
    const score: RoundScore = {
      correct: history.filter((h) => h.correct).length,
      total: history.length,
      at: opts.at,
    };
    next.attempts = current.attempts + 1;
    next.last = score;
    if (better(score, current.best)) next.best = score;
    if (isPoints(opts.points) && opts.points > (current.bestPoints ?? -1)) next.bestPoints = opts.points;
  }
  return { ...book, [conceptId]: next };
}

const isPoints = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

const isScore = (v: unknown): v is RoundScore => {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  return (
    Number.isFinite(s.correct) && Number.isFinite(s.total) && Number.isFinite(s.at) &&
    (s.total as number) > 0 && (s.correct as number) >= 0 && (s.correct as number) <= (s.total as number)
  );
};

/** Read a saved book, dropping anything that is not in the expected shape. */
export function parseStatsBook(raw: unknown): StatsBook {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const book: StatsBook = {};
  for (const [conceptId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    book[conceptId] = {
      attempts: Number.isInteger(v.attempts) && (v.attempts as number) > 0 ? (v.attempts as number) : 0,
      best: isScore(v.best) ? v.best : null,
      last: isScore(v.last) ? v.last : null,
      bestPoints: isPoints(v.bestPoints) ? v.bestPoints : null,
      toReview: Array.isArray(v.toReview) ? v.toReview.filter((id): id is string => typeof id === "string") : [],
    };
  }
  return book;
}
