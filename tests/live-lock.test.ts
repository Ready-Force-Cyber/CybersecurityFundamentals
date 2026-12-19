import { describe, it, expect } from "vitest";
import {
  addLock,
  removeLock,
  isLocked,
  quizLockUntil,
  LIVE_LOCK_GRACE_MS,
  LONG_LOCK_MS,
} from "../src/lib/live-lock";

describe("live-question locks", () => {
  const now = 1_700_000_000_000;

  it("locks a timed question for its time plus a little grace", () => {
    expect(quizLockUntil(now, 20)).toBe(now + 20_000 + LIVE_LOCK_GRACE_MS);
  });

  it("locks an untimed question for the long window", () => {
    expect(quizLockUntil(now, 0)).toBe(now + LONG_LOCK_MS);
  });

  it("is locked until the time runs out, then free again", () => {
    const locks = addLock({}, "q1", now + 1000, now);
    expect(isLocked(locks, "q1", now)).toBe(true);
    expect(isLocked(locks, "q1", now + 1001)).toBe(false);
    expect(isLocked(locks, "other", now)).toBe(false);
  });

  it("keeps the later end when a question is locked again", () => {
    let locks = addLock({}, "q1", now + 5000, now);
    locks = addLock(locks, "q1", now + 1000, now);
    expect(locks.q1).toBe(now + 5000);
  });

  it("drops expired locks as new ones are added", () => {
    let locks = addLock({}, "old", now + 10, now);
    locks = addLock(locks, "new", now + 5000, now + 100);
    expect(Object.keys(locks)).toEqual(["new"]);
  });

  it("can unlock a question early", () => {
    const locks = removeLock(addLock({}, "q1", now + 5000, now), "q1");
    expect(isLocked(locks, "q1", now)).toBe(false);
  });
});
