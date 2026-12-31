// Pure helpers for the instructor's Reports tab: how a session is named in
// the picker, how long its results have left, and the rows of the by-level
// chart. Kept out of the component so they can be unit-tested.

import { SESSION_RETENTION_MS } from "./session-settings";

export interface ReportSession {
  code: string;
  status?: string;
  mode?: string;
  playerCount?: number;
  createdAt?: number;
}

const FORMAT_LABEL: Record<string, string> = {
  quiz: "Live Quiz",
  gameshow: "Game Show",
  closecall: "Close Call",
};

/** "Live Quiz", "Game Show" or "Close Call"; older records without a mode are quizzes. */
export function formatLabel(mode: string | undefined): string {
  return FORMAT_LABEL[mode ?? "quiz"] ?? "Session";
}

/** One line for the session picker: "ABCDEF · Live Quiz · 12 students · 10:14 AM". */
export function sessionLabel(s: ReportSession, clock: (ms: number) => string = clockTime): string {
  const n = s.playerCount ?? 0;
  const parts = [s.code, formatLabel(s.mode), `${n} student${n === 1 ? "" : "s"}`];
  if (s.createdAt) parts.push(clock(s.createdAt));
  return parts.join(" · ");
}

function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "3 h 20 min", "45 min", or "less than a minute". */
export function timeLeftLabel(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export interface Expiry {
  code: string;
  msLeft: number;
}

/**
 * The session whose results are deleted next, among the ones a report covers
 * ("all", or one code). Null when none of them has a known start time.
 */
export function soonestExpiry(sessions: ReportSession[], selected: string, now: number): Expiry | null {
  let soonest: Expiry | null = null;
  for (const s of sessions) {
    if (selected !== "all" && s.code !== selected) continue;
    if (!s.createdAt || !Number.isFinite(s.createdAt)) continue;
    const msLeft = Math.max(0, s.createdAt + SESSION_RETENTION_MS - now);
    if (!soonest || msLeft < soonest.msLeft) soonest = { code: s.code, msLeft };
  }
  return soonest;
}

export interface LevelRow {
  level: string;
  label: string;
  attempted: number;
  correct: number;
  /** 0-100, rounded. */
  percent: number;
}

const LEVEL_ORDER = ["easy", "medium", "hard"];

/** Rows for "Answers right by level": Easy, Medium, Hard, then anything else. */
export function levelRows(breakdown: Record<string, { attempted: number; correct: number }> | undefined): LevelRow[] {
  return Object.entries(breakdown ?? {})
    .filter(([, v]) => v.attempted > 0)
    .map(([level, v]) => ({
      level,
      label: level === "unknown" ? "Other" : level.charAt(0).toUpperCase() + level.slice(1),
      attempted: v.attempted,
      correct: v.correct,
      percent: Math.round((v.correct / v.attempted) * 100),
    }))
    .sort((a, b) => {
      const ia = LEVEL_ORDER.indexOf(a.level);
      const ib = LEVEL_ORDER.indexOf(b.level);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.level.localeCompare(b.level);
    });
}
