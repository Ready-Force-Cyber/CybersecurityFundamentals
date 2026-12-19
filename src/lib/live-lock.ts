// Live-question locks.
//
// Solo practice grades through /api/questions/check, which shows the right
// answer after a wrong one: that is how solo practice teaches. Live games use
// the same question bank, so without this a student could send the question on
// their screen in a live quiz or game show to that route and read the answer.
//
// While a question is on screen in a live game it is "locked": the solo check
// refuses it until the lock runs out. Locks are short (the question's time
// plus a little grace) and kept server-side only. Pure functions, shared by the
// Node server and the Cloudflare GlobalDO.

/** question id → time (ms) the lock ends. */
export type LiveLocks = Record<string, number>;

/** Extra time after a question's limit, for slow networks and late answers. */
export const LIVE_LOCK_GRACE_MS = 15_000;
/** Untimed questions (an accessibility option) and game-show turns. */
export const LONG_LOCK_MS = 10 * 60_000;

export const LIVE_LOCK_MESSAGE =
  "This question is being played in a live class game right now, so its answer stays hidden for a few minutes. Try again shortly, or leave this round.";

/** When a live-quiz question served now should unlock. */
export function quizLockUntil(now: number, timePerQuestionSeconds: number): number {
  return now + (timePerQuestionSeconds > 0 ? timePerQuestionSeconds * 1000 + LIVE_LOCK_GRACE_MS : LONG_LOCK_MS);
}

/** Add (or extend) a lock, dropping any that have run out. */
export function addLock(locks: LiveLocks, id: string, until: number, now: number): LiveLocks {
  const next: LiveLocks = {};
  for (const [k, v] of Object.entries(locks)) if (v > now) next[k] = v;
  next[id] = Math.max(next[id] ?? 0, until);
  return next;
}

/** Remove a lock early (e.g. a game-show turn is over). */
export function removeLock(locks: LiveLocks, id: string): LiveLocks {
  const { [id]: _gone, ...rest } = locks;
  return rest;
}

export function isLocked(locks: LiveLocks, id: string, now: number): boolean {
  return (locks[id] ?? 0) > now;
}
