import { describe, it, expect } from "vitest";
import { formatLabel, levelRows, sessionLabel, soonestExpiry, timeLeftLabel } from "../src/lib/reports";
import { SESSION_RETENTION_MS } from "../src/lib/session-settings";

const HOUR = 60 * 60 * 1000;

describe("sessionLabel", () => {
  const clock = () => "10:14 AM";

  it("names the code, the format, the students and the start time", () => {
    expect(sessionLabel({ code: "ABCDEF", mode: "gameshow", playerCount: 12, createdAt: 1 }, clock)).toBe(
      "ABCDEF · Game Show · 12 students · 10:14 AM",
    );
  });

  it("uses the singular for one student and leaves out an unknown start time", () => {
    expect(sessionLabel({ code: "ABCDEF", mode: "closecall", playerCount: 1 }, clock)).toBe(
      "ABCDEF · Close Call · 1 student",
    );
  });

  it("treats a session with no recorded format as a quiz", () => {
    expect(formatLabel(undefined)).toBe("Live Quiz");
    expect(formatLabel("something-new")).toBe("Session");
  });
});

describe("timeLeftLabel", () => {
  it("reads in hours and minutes", () => {
    expect(timeLeftLabel(3 * HOUR + 20 * 60_000)).toBe("3 h 20 min");
    expect(timeLeftLabel(2 * HOUR)).toBe("2 h");
    expect(timeLeftLabel(45 * 60_000 + 59_000)).toBe("45 min");
  });

  it("never goes below zero", () => {
    expect(timeLeftLabel(30_000)).toBe("less than a minute");
    expect(timeLeftLabel(-5 * HOUR)).toBe("less than a minute");
  });
});

describe("soonestExpiry", () => {
  const now = 100 * HOUR;
  const sessions = [
    { code: "NEWER1", createdAt: now - 1 * HOUR },
    { code: "OLDER1", createdAt: now - 20 * HOUR },
    { code: "NOTIME" },
  ];

  it("finds the session that is deleted next", () => {
    expect(soonestExpiry(sessions, "all", now)).toEqual({ code: "OLDER1", msLeft: SESSION_RETENTION_MS - 20 * HOUR });
  });

  it("looks at one session when one is chosen", () => {
    expect(soonestExpiry(sessions, "NEWER1", now)).toEqual({ code: "NEWER1", msLeft: SESSION_RETENTION_MS - 1 * HOUR });
  });

  it("is null when nothing has a known start time", () => {
    expect(soonestExpiry(sessions, "NOTIME", now)).toBeNull();
    expect(soonestExpiry([], "all", now)).toBeNull();
  });

  it("stops at zero for a session past its time", () => {
    expect(soonestExpiry([{ code: "LATE01", createdAt: now - 30 * HOUR }], "all", now)?.msLeft).toBe(0);
  });
});

describe("levelRows", () => {
  it("orders Easy, Medium, Hard and works out each percentage", () => {
    const rows = levelRows({
      hard: { attempted: 4, correct: 1 },
      easy: { attempted: 3, correct: 3 },
      medium: { attempted: 3, correct: 2 },
    });
    expect(rows.map((r) => [r.label, r.percent])).toEqual([
      ["Easy", 100],
      ["Medium", 67],
      ["Hard", 25],
    ]);
  });

  it("puts unlabelled questions last, as Other, and skips empty levels", () => {
    const rows = levelRows({
      unknown: { attempted: 2, correct: 1 },
      easy: { attempted: 0, correct: 0 },
      hard: { attempted: 1, correct: 1 },
    });
    expect(rows.map((r) => r.label)).toEqual(["Hard", "Other"]);
  });

  it("is empty for no data", () => {
    expect(levelRows(undefined)).toEqual([]);
  });
});
