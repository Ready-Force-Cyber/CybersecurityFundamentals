// Shared instructor-metrics aggregation, used by both runtimes: the Node
// server (server.ts) and the Cloudflare Worker (src/worker/index.ts). Keeping
// it here means the two can't drift, and the logic is unit-testable without
// standing up either server.

export interface MetricsHistoryEntry {
  question?: {
    id?: string;
    question?: string;
    concept?: string;
    difficulty?: string;
  };
  correct?: boolean;
  timeTaken?: number;
}

export interface MetricsPlayer {
  id: string;
  name: string;
  score: number;
  history?: MetricsHistoryEntry[];
  /** The session this player was in, so a report can tell two classes apart. */
  session?: string;
}

/** Per-question rollup — the "which questions did my class miss?" view. */
export interface QuestionStat {
  id: string;
  question: string;
  concept: string;
  difficulty: string;
  attempted: number;
  correct: number;
  /** 0-100, rounded. */
  percentMissed: number;
}

export interface StudentStat {
  uid: string;
  name: string;
  score: number;
  completionTime: number;
  attempted: number;
  correct: number;
  /** 0-100, rounded. */
  accuracy: number;
  wrongQuestions: string[];
  /** The session code, when the server recorded one. */
  session?: string;
}

export interface Metrics {
  totalStudents: number;
  averageScore: number;
  totalQuestionsAttempted: number;
  totalCorrect: number;
  accuracy: number;
  skillBreakdown: Record<string, { attempted: number; correct: number }>;
  students: StudentStat[];
  questionStats: QuestionStat[];
}

export function computeMetrics(players: MetricsPlayer[]): Metrics {
  const totalStudents = players.length;
  const averageScore = totalStudents
    ? Math.round(players.reduce((acc, p) => acc + (p.score || 0), 0) / totalStudents)
    : 0;

  let totalQuestionsAttempted = 0;
  let totalCorrect = 0;
  const skillBreakdown: Record<string, { attempted: number; correct: number }> = {};

  // Keyed by question id where available, else by question text, so questions
  // are still grouped sensibly for older history entries without an id.
  const byQuestion = new Map<string, QuestionStat>();

  const students: StudentStat[] = players.map((p) => {
    let completionTime = 0;
    let attempted = 0;
    let correct = 0;
    const wrongQuestions: string[] = [];

    for (const h of p.history ?? []) {
      attempted++;
      if (h.correct) correct++;
      totalQuestionsAttempted++;
      if (h.correct) totalCorrect++;

      const difficulty = h.question?.difficulty || "unknown";
      skillBreakdown[difficulty] = skillBreakdown[difficulty] || { attempted: 0, correct: 0 };
      skillBreakdown[difficulty].attempted++;
      if (h.correct) skillBreakdown[difficulty].correct++;

      completionTime += h.timeTaken || 0;
      const text = h.question?.question || "Unknown Question";
      if (!h.correct) wrongQuestions.push(text);

      const key = h.question?.id || text;
      let stat = byQuestion.get(key);
      if (!stat) {
        stat = {
          id: h.question?.id || key,
          question: text,
          concept: h.question?.concept || "unknown",
          difficulty,
          attempted: 0,
          correct: 0,
          percentMissed: 0,
        };
        byQuestion.set(key, stat);
      }
      stat.attempted++;
      if (h.correct) stat.correct++;
    }

    return {
      uid: p.id,
      name: p.name,
      score: p.score,
      completionTime,
      attempted,
      correct,
      accuracy: attempted ? Math.round((correct / attempted) * 100) : 0,
      wrongQuestions,
      ...(p.session ? { session: p.session } : {}),
    };
  });

  const questionStats = [...byQuestion.values()]
    .map((s) => ({
      ...s,
      percentMissed: s.attempted ? Math.round(((s.attempted - s.correct) / s.attempted) * 100) : 0,
    }))
    // Most-missed first; break ties by sample size, then id for stable output.
    .sort(
      (a, b) =>
        b.percentMissed - a.percentMissed ||
        b.attempted - a.attempted ||
        a.id.localeCompare(b.id),
    );

  return {
    totalStudents,
    averageScore,
    totalQuestionsAttempted,
    totalCorrect,
    accuracy: totalQuestionsAttempted
      ? Math.round((totalCorrect / totalQuestionsAttempted) * 100)
      : 0,
    skillBreakdown,
    students,
    questionStats,
  };
}

export interface Suggestion {
  title: string;
  description: string;
}

/**
 * The AI's reply, reduced to what the page shows: at most five suggestions,
 * each a title and a description of sensible length. The reply is text from
 * an outside service, so nothing else in it is passed on.
 */
export function cleanSuggestions(raw: unknown): Suggestion[] {
  const list = (raw as { suggestions?: unknown } | null)?.suggestions;
  if (!Array.isArray(list)) return [];
  const out: Suggestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const { title, description } = item as Record<string, unknown>;
    if (typeof title !== "string" || typeof description !== "string") continue;
    const t = title.trim().slice(0, 140);
    const d = description.trim().slice(0, 800);
    if (t && d) out.push({ title: t, description: d });
    if (out.length === 5) break;
  }
  return out;
}

/** What the AI suggestions see: class totals only, no student names or ids. */
export interface AnonymousMetrics {
  totalStudents: number;
  averageScore: number;
  totalQuestionsAttempted: number;
  accuracy: number;
  skillBreakdown: Record<string, { attempted: number; correct: number }>;
  /** The most-missed questions, by text and how often they were missed. */
  mostMissed: { question: string; concept: string; difficulty: string; attempted: number; percentMissed: number }[];
}

/**
 * Strip every per-student detail before anything is sent to an outside AI
 * service. Student nicknames (and their scores) are students' data; the
 * teaching suggestions only need how the class did as a whole.
 */
export function anonymizeMetrics(m: Metrics): AnonymousMetrics {
  return {
    totalStudents: m.totalStudents,
    averageScore: m.averageScore,
    totalQuestionsAttempted: m.totalQuestionsAttempted,
    accuracy: m.accuracy,
    skillBreakdown: m.skillBreakdown,
    mostMissed: m.questionStats.slice(0, 10).map((q) => ({
      question: q.question,
      concept: q.concept,
      difficulty: q.difficulty,
      attempted: q.attempted,
      percentMissed: q.percentMissed,
    })),
  };
}
