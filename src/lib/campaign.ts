import type { Question } from "../constants";

/**
 * Minimum accuracy (%) required to complete a concept and unlock the next one.
 *
 * This was previously 100%, which meant a single wrong answer in a three
 * question set locked the learner out and made them replay the identical
 * items. 80% leaves room for one slip in a five question set while still
 * requiring genuine mastery.
 */
export const CAMPAIGN_PASS_THRESHOLD = 80;

export interface AttemptEntry {
  question: Question;
  correct: boolean;
  timeTaken: number;
}

export function hasPassedConcept(accuracy: number): boolean {
  return accuracy >= CAMPAIGN_PASS_THRESHOLD;
}

/**
 * The distinct questions the learner answered incorrectly, in the order they
 * were first seen — the set replayed by "Retry missed questions".
 */
export function getMissedQuestions(history: AttemptEntry[]): Question[] {
  const seen = new Set<string>();
  const missed: Question[] = [];
  for (const entry of history) {
    if (entry.correct || !entry.question) continue;
    const key = entry.question.id || entry.question.question;
    if (seen.has(key)) continue;
    seen.add(key);
    missed.push(entry.question);
  }
  return missed;
}

/**
 * The concept unlocked by completing `conceptId`, or null when it is the last
 * one in the path.
 */
export function nextConceptId(
  concepts: { id: string }[],
  conceptId: string | null,
): string | null {
  if (!conceptId) return null;
  const idx = concepts.findIndex((c) => c.id === conceptId);
  if (idx === -1 || idx >= concepts.length - 1) return null;
  return concepts[idx + 1].id;
}

// ---------------------------------------------------------------------------
// Skill progress, level by level.
//
// A skill used to count as complete after one passed round at any difficulty,
// so a single right answer on a one-question level completed it while a mixed
// round needed every answer. Progress is now kept per question: the learner's
// browser remembers which questions they have answered correctly in a skill
// mission, and each level of a skill (Easy, Medium, Hard) is earned once
// enough of that level's questions are among them. A skill is complete when
// every level it has questions for is earned, whichever way the learner got
// there: one mixed round, one level at a time, or retrying what they missed.
// ---------------------------------------------------------------------------

export type SkillLevel = "easy" | "medium" | "hard";
export const SKILL_LEVELS: SkillLevel[] = ["easy", "medium", "hard"];

export interface LevelProgress {
  /** Questions this skill has at this level. */
  total: number;
  /** How many of them the learner has answered correctly. */
  mastered: number;
  /** How many are needed to earn the level (the pass threshold, rounded up). */
  needed: number;
  /** False when the level has no questions: nothing to earn. */
  earned: boolean;
}

export interface SkillProgress {
  levels: Record<SkillLevel, LevelProgress>;
  /** Levels this skill has questions for. */
  available: number;
  /** How many of those are earned. */
  earnedCount: number;
  /** Every available level is earned (and there is at least one). */
  complete: boolean;
}

/** Where a learner stands on one skill, given the questions they have got right. */
export function skillProgress(
  bank: Pick<Question, "id" | "concept" | "difficulty">[],
  conceptId: string,
  masteredIds: Iterable<string>,
): SkillProgress {
  const mastered = masteredIds instanceof Set ? (masteredIds as Set<string>) : new Set(masteredIds);
  const levels = {} as Record<SkillLevel, LevelProgress>;
  let available = 0;
  let earnedCount = 0;
  for (const level of SKILL_LEVELS) {
    const questions = bank.filter((q) => q.concept === conceptId && q.difficulty === level);
    const total = questions.length;
    const got = questions.filter((q) => mastered.has(q.id)).length;
    const needed = Math.ceil((total * CAMPAIGN_PASS_THRESHOLD) / 100);
    const earned = total > 0 && got >= needed;
    levels[level] = { total, mastered: got, needed, earned };
    if (total > 0) available += 1;
    if (earned) earnedCount += 1;
  }
  return { levels, available, earnedCount, complete: available > 0 && earnedCount === available };
}

/** The ids of the questions answered correctly in a round. */
export function correctQuestionIds(history: AttemptEntry[]): string[] {
  const ids = new Set<string>();
  for (const entry of history) {
    if (entry.correct && entry.question?.id) ids.add(entry.question.id);
  }
  return [...ids];
}

/**
 * The difficulty a learner should play next on a skill. Stays on the level
 * they have chosen while that still earns something (a mixed round always
 * does, until the skill is complete); otherwise moves to the first level
 * they have not earned. Null when there is nothing left to earn.
 */
export function nextLevelToPlay(
  progress: SkillProgress,
  chosen: "all" | SkillLevel,
): "all" | SkillLevel | null {
  if (progress.complete || progress.available === 0) return null;
  if (chosen === "all") return "all";
  const open = (level: SkillLevel) => progress.levels[level].total > 0 && !progress.levels[level].earned;
  if (open(chosen)) return chosen;
  return SKILL_LEVELS.find(open) ?? null;
}

/** A rough "about N minutes" for a round, at a careful reader's pace. */
export function estimateMinutes(questionCount: number): number {
  return Math.max(1, Math.round(questionCount * 0.75));
}

/**
 * A skill completed under the old rule (one passed round) stays complete:
 * show every level it has as earned rather than taking progress away.
 */
export function asComplete(progress: SkillProgress): SkillProgress {
  const levels = {} as Record<SkillLevel, LevelProgress>;
  for (const level of SKILL_LEVELS) {
    const l = progress.levels[level];
    levels[level] = { ...l, earned: l.total > 0 };
  }
  return { levels, available: progress.available, earnedCount: progress.available, complete: true };
}

/** How many questions a mission at `level` holds for a skill ("all" = every level). */
export function missionSize(progress: SkillProgress, level: "all" | SkillLevel): number {
  if (level === "all") return SKILL_LEVELS.reduce((sum, l) => sum + progress.levels[l].total, 0);
  return progress.levels[level].total;
}

/** Where one level stands part-way through a round. */
export interface RoundGoal {
  level: SkillLevel;
  needed: number;
  /** Questions of this level answered correctly, before and during the round. */
  mastered: number;
  earnedBefore: boolean;
  earned: boolean;
  /** Whether the questions left in the round are enough to earn the level. */
  reachable: boolean;
}

/**
 * The goal for each level a round plays: how many right answers the level
 * needs, how many the learner has, and whether the round can still earn it.
 * `results` holds right/wrong for the questions answered so far, in order.
 */
export function roundGoals(
  levelsBefore: Record<SkillLevel, LevelProgress>,
  masteredIds: Iterable<string>,
  questions: { id: string; difficulty?: string }[],
  results: boolean[],
): RoundGoal[] {
  const already = new Set(masteredIds);
  return SKILL_LEVELS.filter((level) => questions.some((q) => q.difficulty === level)).map((level) => {
    const before = levelsBefore[level];
    let gained = 0;
    let stillToCome = 0;
    questions.forEach((q, i) => {
      if (q.difficulty !== level || already.has(q.id)) return;
      if (i >= results.length) stillToCome++;
      else if (results[i]) gained++;
    });
    const mastered = Math.min(before.total, before.mastered + gained);
    return {
      level,
      needed: before.needed,
      mastered,
      earnedBefore: before.earned,
      earned: before.earned || (before.total > 0 && mastered >= before.needed),
      reachable: mastered + stillToCome >= before.needed,
    };
  });
}

/** One plain sentence telling the learner what the round's goal is right now. */
export function goalSentence(goals: RoundGoal[], labelOf: (level: SkillLevel) => string): string | null {
  if (goals.length === 0) return null;
  if (goals.length > 1) {
    return goals.every((g) => g.earned)
      ? "Every level in this round is earned."
      : "Get a level's questions right to earn it. Earn every level to complete the skill.";
  }
  const g = goals[0];
  const label = labelOf(g.level);
  if (g.earnedBefore) return `You have already earned the ${label} level. This round is practice.`;
  if (g.earned) return `${label} level earned!`;
  if (!g.reachable) {
    return `You need ${g.needed} right to earn the ${label} level. Finish the round, then practice the ones you missed.`;
  }
  return g.mastered === 0
    ? `Get ${g.needed} right to earn the ${label} level.`
    : `Get ${g.needed - g.mastered} more right to earn the ${label} level.`;
}

// ---- How a finished round went ------------------------------------------------

export interface RoundOutcome {
  /** Right answers, and questions answered, in this round. */
  correct: number;
  total: number;
  /** The levels this round played, easiest first. */
  levelsPlayed: SkillLevel[];
  /** Levels earned by this round that were not earned before it. */
  newLevels: SkillLevel[];
  /** A points total above the learner's previous best for the skill. */
  newBest: boolean;
  /**
   * Whether the round has something to celebrate: a level earned, a new best,
   * or a score at or above the pass mark. A round with none of these still
   * ends kindly, but without confetti: cheering a miss tells the learner
   * nothing, and makes the cheer worth less when they do earn it.
   */
  celebrate: boolean;
}

/** Sum up a finished solo round. `before` and `after` are left out for a round that earns no levels. */
export function roundOutcome(input: {
  history: { question?: { difficulty?: string } | null; correct: boolean }[];
  before?: Record<SkillLevel, LevelProgress> | null;
  after?: Record<SkillLevel, LevelProgress> | null;
  /** Game-show points for a full mission; left out for a retry, which sets no best. */
  points?: number | null;
  previousBest?: number | null;
}): RoundOutcome {
  const { history, before, after, points, previousBest } = input;
  const total = history.length;
  const correct = history.filter((h) => h.correct).length;
  const levelsPlayed = SKILL_LEVELS.filter((level) => history.some((h) => h.question?.difficulty === level));
  const newLevels = before && after ? SKILL_LEVELS.filter((level) => after[level].earned && !before[level].earned) : [];
  const newBest = typeof points === "number" && typeof previousBest === "number" && points > previousBest;
  const passed = total > 0 && correct * 100 >= total * CAMPAIGN_PASS_THRESHOLD;
  return { correct, total, levelsPlayed, newLevels, newBest, celebrate: newLevels.length > 0 || newBest || passed };
}
