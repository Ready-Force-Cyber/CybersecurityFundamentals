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
