import type { Question } from "../constants";

/** Difficulty choice for solo practice; "all" means no filtering. */
export type SoloDifficulty = "all" | "easy" | "medium" | "hard";

export const SOLO_DIFFICULTIES: SoloDifficulty[] = ["all", "easy", "medium", "hard"];

export interface SoloSelection {
  /** A concept id, or null for an all-topics round. */
  conceptId: string | null;
  difficulty: SoloDifficulty;
  /** Optional cap on how many questions to serve (used by all-topics rounds). */
  limit?: number;
  /**
   * Randomness for a capped all-topics round, so each round draws different
   * questions. Omit it for a repeatable pick (the first questions of each skill).
   */
  rng?: () => number;
}

const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

/**
 * Pick the questions for a solo round.
 *
 * Handles both modes the campaign offers: a single concept, or all topics
 * (`conceptId: null`). Difficulty is applied on top of either.
 *
 * A single skill's mission runs easy to hard, so it builds up. A capped
 * all-topics round takes turns between the skills, so every skill is in it
 * however the bank happens to be ordered.
 */
export function selectSoloQuestions(bank: Question[], sel: SoloSelection): Question[] {
  let pool = sel.conceptId ? bank.filter((q) => q.concept === sel.conceptId) : [...bank];

  if (sel.difficulty !== "all") {
    pool = pool.filter((q) => q.difficulty === sel.difficulty);
  }

  if (sel.conceptId) {
    // Array.prototype.sort is stable: bank order is kept within a level.
    pool.sort((a, b) => (DIFFICULTY_ORDER[a.difficulty] ?? 0) - (DIFFICULTY_ORDER[b.difficulty] ?? 0));
  }

  if (sel.limit !== undefined && sel.limit > 0 && pool.length > sel.limit) {
    pool = sel.conceptId ? pool.slice(0, sel.limit) : spreadAcrossConcepts(pool, sel.limit, sel.rng);
  }
  return pool;
}

/** Take `limit` questions, one skill at a time in turn, so none is left out. */
function spreadAcrossConcepts(pool: Question[], limit: number, rng?: () => number): Question[] {
  const mix = <T,>(items: T[]): T[] => {
    if (!rng) return items;
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const groups = new Map<string, Question[]>();
  for (const q of pool) {
    const group = groups.get(q.concept);
    if (group) group.push(q);
    else groups.set(q.concept, [q]);
  }
  const queues = [...groups.values()].map(mix);
  const picked: Question[] = [];
  for (let turn = 0; picked.length < limit && queues.some((queue) => turn < queue.length); turn++) {
    for (const queue of queues) {
      if (picked.length < limit && turn < queue.length) picked.push(queue[turn]);
    }
  }
  // Skills alternate in the round rather than arriving in blocks.
  return mix(picked);
}

/**
 * How many questions exist for each difficulty, given a concept (or all
 * topics). Lets the UI show counts and disable choices that would produce an
 * empty round — important while the bank is small.
 */
export function difficultyAvailability(
  bank: Question[],
  conceptId: string | null,
): Record<SoloDifficulty, number> {
  const counts = { all: 0, easy: 0, medium: 0, hard: 0 } as Record<SoloDifficulty, number>;
  for (const difficulty of SOLO_DIFFICULTIES) {
    counts[difficulty] = selectSoloQuestions(bank, { conceptId, difficulty }).length;
  }
  return counts;
}

/**
 * Pick the questions belonging to one campaign concept.
 *
 * This filters on each question's `concept` tag rather than slicing the bank
 * positionally, so questions can be added to (or removed from) any concept
 * without changing what the other concepts serve.
 */
export function selectConceptQuestions(
  bank: Question[],
  conceptId: string | null,
): Question[] {
  if (!conceptId) return [];
  return bank.filter((q) => q.concept === conceptId);
}

/**
 * Repair a persisted question bank against the built-in one.
 *
 * The Cloudflare GlobalDO stores the question bank, so a bank saved before a
 * schema field existed keeps being served forever and silently disables every
 * feature that depends on that field. This happened in production: a bank
 * saved before questions carried a `concept` was still being served months
 * later, which left concept filtering, the standards report and item analysis
 * with nothing to group by.
 *
 * Rather than discard a stored bank (which would throw away instructor edits),
 * fill in the metadata that is missing, matching on question id. Custom
 * questions with no built-in counterpart are passed through untouched.
 */
export function reconcileBank(
  stored: unknown,
  builtIn: Question[],
): { questions: Question[]; repaired: boolean } {
  if (!Array.isArray(stored)) return { questions: builtIn, repaired: false };

  const byId = new Map(builtIn.map((q) => [q.id, q]));
  let repaired = false;

  const questions = stored.map((raw: any) => {
    const reference = byId.get(raw?.id);
    if (!reference) return raw as Question;

    const patched = { ...raw } as Question;
    if (!patched.concept && reference.concept) {
      patched.concept = reference.concept;
      repaired = true;
    }
    if (!patched.standards && reference.standards) {
      patched.standards = reference.standards;
      repaired = true;
    }
    return patched;
  });

  return { questions, repaired };
}

/**
 * The ids of the built-in bank before new built-in questions were tracked:
 * questions "1" to "15". A stored bank with no record of what it has been
 * offered is taken to have been offered these.
 */
export const ORIGINAL_BUILT_IN_IDS: readonly string[] = Array.from({ length: 15 }, (_, i) => String(i + 1));

/**
 * Bring questions added to the built-in bank into a stored bank, once.
 *
 * A stored bank (one an instructor has edited) is served in place of the
 * built-in one, so questions added to the built-in set in a later release
 * would never reach that class. This adds each new built-in question a single
 * time. `offered` is the list of built-in ids this stored bank has already
 * been offered: a question on it is never added again, so one an instructor
 * removed stays removed.
 */
export function mergeNewBuiltIns(
  stored: Question[],
  builtIn: Question[],
  offered: readonly string[] | undefined,
): { questions: Question[]; offered: string[]; added: number } {
  const seen = new Set(offered ?? ORIGINAL_BUILT_IN_IDS);
  const have = new Set(stored.map((q) => q.id));
  const fresh = builtIn.filter((q) => !seen.has(q.id) && !have.has(q.id));
  return {
    questions: fresh.length ? [...stored, ...fresh.map((q) => ({ ...q }))] : stored,
    offered: builtIn.map((q) => q.id),
    added: fresh.length,
  };
}
