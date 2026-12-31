// The answer review at the end of a solo round: what the learner chose, the
// right answer and why, with the questions they missed first.
//
// Everything here was already shown to the learner during the round (the
// server reveals an answer once it has graded one), so this holds nothing the
// browser did not already have. It is kept in memory for the results screen
// only and is not saved.

export interface ReviewEntry {
  question: { id?: string; question?: string } | null | undefined;
  correct: boolean;
  /** The option the learner chose. */
  picked?: string;
  /** What the server revealed after grading. */
  correctAnswer?: string;
  explanation?: string;
}

export interface ReviewItem {
  id: string;
  /** The question's place in the round, counted from 1. */
  number: number;
  question: string;
  correct: boolean;
  picked: string | null;
  correctAnswer: string | null;
  explanation: string | null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * Sort a round's answers into the ones to go over and the ones that were
 * right, each in the order they were asked. If a question somehow appears
 * twice, its latest answer is the one that counts.
 */
export function soloReview(history: readonly ReviewEntry[]): { missed: ReviewItem[]; right: ReviewItem[] } {
  const byId = new Map<string, ReviewItem>();
  history.forEach((entry, index) => {
    const question = text(entry?.question?.question);
    if (!question) return;
    const id = text(entry.question?.id) ?? question;
    byId.set(id, {
      id,
      number: byId.get(id)?.number ?? index + 1,
      question,
      correct: entry.correct === true,
      picked: text(entry.picked),
      correctAnswer: text(entry.correctAnswer),
      explanation: text(entry.explanation),
    });
  });
  const items = [...byId.values()].sort((a, b) => a.number - b.number);
  return { missed: items.filter((i) => !i.correct), right: items.filter((i) => i.correct) };
}
