/**
 * What the hosting screen says about a session: the setup in one line,
 * whether the time limit is long enough, and how far the class has got.
 */

export interface SetupInfo {
  mode?: "quiz" | "gameshow" | "closecall";
  difficulty?: string;
  questionCount?: number;
  timePerQuestion?: number;
  teamCount?: number;
}

const LEVELS: Record<string, string> = { all: "Mixed", easy: "Easy", medium: "Medium", hard: "Hard" };

export function formatName(mode: SetupInfo["mode"]): string {
  return mode === "gameshow" ? "Game Show" : mode === "closecall" ? "Close Call" : "Live Quiz";
}

/** "Live Quiz · Mixed · 10 questions · 20s each". */
export function setupSummary(s: SetupInfo): string {
  const parts = [formatName(s.mode)];
  if (s.mode === "closecall") {
    if (s.questionCount) parts.push(`${s.questionCount} round${s.questionCount === 1 ? "" : "s"}`);
    return parts.join(" · ");
  }
  parts.push(LEVELS[s.difficulty ?? "all"] ?? "Mixed");
  if (s.mode === "gameshow") {
    if (s.teamCount) parts.push(`${s.teamCount} teams`);
    return parts.join(" · ");
  }
  if (s.questionCount) parts.push(`${s.questionCount} question${s.questionCount === 1 ? "" : "s"}`);
  if (s.timePerQuestion !== undefined) parts.push(s.timePerQuestion === 0 ? "untimed" : `${s.timePerQuestion}s each`);
  return parts.join(" · ");
}

export interface TimeAdvice {
  /** False when a student using every second could not finish. */
  enough: boolean;
  text: string;
}

function minutesLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const m = Math.ceil(seconds / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

/** Does the session time limit leave room for every question? */
export function timeAdvice(questionCount: number, timePerQuestion: number, durationMinutes: number): TimeAdvice {
  const limit = `${durationMinutes} minute${durationMinutes === 1 ? "" : "s"}`;
  if (timePerQuestion === 0) {
    return {
      enough: true,
      text: `Untimed questions: the session ends after ${limit}, finished or not. Allow extra time.`,
    };
  }
  const needed = questionCount * timePerQuestion;
  const most = `${questionCount} question${questionCount === 1 ? "" : "s"} × ${timePerQuestion}s is ${minutesLabel(needed)} at most`;
  return needed <= durationMinutes * 60
    ? { enough: true, text: `${most}, so ${limit} is enough.` }
    : { enough: false, text: `${most}. ${limit} may cut slower students off: raise the limit or shorten the time per question.` };
}

export interface ProgressPlayer {
  answered?: number;
}

export interface ClassProgress {
  players: number;
  finished: number;
  /** True when there is at least one player and all of them are done. */
  allFinished: boolean;
  /** Share of all answers given so far, 0 to 100. */
  percent: number;
}

export function classProgress(players: ProgressPlayer[], total: number): ClassProgress {
  if (total <= 0 || players.length === 0) return { players: players.length, finished: 0, allFinished: false, percent: 0 };
  const done = (p: ProgressPlayer) => Math.min(total, Math.max(0, p.answered ?? 0));
  const finished = players.filter((p) => done(p) >= total).length;
  const answered = players.reduce((sum, p) => sum + done(p), 0);
  return {
    players: players.length,
    finished,
    allFinished: finished === players.length,
    percent: Math.round((answered / (players.length * total)) * 100),
  };
}

/** One student's place: "Finished", "Not started", or "6 of 10". */
export function progressLabel(answered: number | undefined, total: number): string {
  const n = Math.min(total, Math.max(0, answered ?? 0));
  if (total > 0 && n >= total) return "Finished";
  if (n === 0) return "Not started";
  return `${n} of ${total}`;
}
