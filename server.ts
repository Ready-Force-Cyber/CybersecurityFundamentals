import dotenv from "dotenv";
import express from "express";
import path from "path";
import crypto from "crypto";
import helmet from "helmet";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import type { Question } from "./src/constants";
import { CYBER_QUESTIONS } from "./src/server-data/question-bank";
import { computeMetrics, anonymizeMetrics, cleanSuggestions } from "./src/lib/metrics";
import { tokensMatch } from "./src/lib/player-auth";
import {
  type RateTable,
  FAILED_SIGN_IN_KEY,
  FAILED_SIGN_IN_LIMIT,
  FAILED_SIGN_IN_WINDOW_MS,
  SIGN_IN_PAUSED_MESSAGE,
  isOverLimit,
  rateKeyForAddress,
  recordHit,
} from "./src/lib/rate-limit";
import { normalizeTimePerQuestion, SESSION_RETENTION_MS } from "./src/lib/session-settings";
import { normalizeDisplayName } from "./src/lib/display-name";
import { isAllowedName, NAME_NOT_ALLOWED } from "./src/lib/name-filter";
import { addQuestion, updateQuestion, removeQuestion, validateBank } from "./src/lib/bank-edits";
import {
  type QuizProgress,
  toPublicQuestion,
  gradeAnswer,
  revealAnswer,
  hintFor,
  selectQuizQuestions,
  serveQuizQuestion,
  answerQuizQuestion,
  quizReview,
} from "./src/lib/quiz";
import {
  type GameShowState,
  createGameShowState,
  assignTeam,
  spinWheel,
  applySpin,
  applyAnswer,
  nextTurn,
  activeTeam,
} from "./src/lib/gameshow";
import {
  type CloseCallState,
  createCloseCallState,
  submitGuess,
  revealRound,
  nextRound,
  closeCallView,
} from "./src/lib/closecall";
import { CLOSE_CALL_ITEMS } from "./src/server-data/closecall-items";
import {
  type LiveLocks,
  addLock,
  removeLock,
  isLocked,
  quizLockUntil,
  LONG_LOCK_MS,
  LIVE_LOCK_MESSAGE,
} from "./src/lib/live-lock";

// Local development reads settings (APP_PASSWORD, GEMINI_API_KEY) from .env.
// Variables already set in the environment win, so hosting is unaffected.
dotenv.config({ quiet: true });

// ---------------------------------------------------------------------------
// Auth: a single shared instructor password, exchanged for a signed token.
// ---------------------------------------------------------------------------
// There is deliberately no built-in password. This repository is public, so
// any default written here is known to everyone; with APP_PASSWORD unset,
// instructor sign-in is refused rather than falling back to one.
const APP_PASSWORD = process.env.APP_PASSWORD || "";
// Tokens are signed with a random secret made when the server starts, never
// with anything derived from the password: a stolen token must not let anyone
// test password guesses offline. Restarting the server signs everyone out.
const TOKEN_SECRET = crypto.randomBytes(32);
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
/** Tokens signed out before they expired: signature → expiry time. */
const revokedTokens = new Map<string, number>();

function createToken(): string {
  const exp = String(Date.now() + TOKEN_TTL_MS);
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(exp).digest("hex");
  return `${exp}.${sig}`;
}

/**
 * The one way a token is written: its expiry time in digits, a dot, and 64
 * lower-case hex characters. Anything else is refused outright. Hex decodes
 * from capitals too (and stops quietly at the first bad character), so without
 * this a signed-out token came back to life with its signature retyped in
 * capitals: the sign-out list holds the signature exactly as issued.
 */
const TOKEN_SHAPE = /^\d{1,15}\.[0-9a-f]{64}$/;

function verifyToken(token: string): boolean {
  if (!APP_PASSWORD) return false;
  if (typeof token !== "string" || !TOKEN_SHAPE.test(token)) return false;
  const [exp, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(exp).digest("hex");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) {
      return false;
    }
  } catch {
    return false;
  }
  if (revokedTokens.has(sig)) return false;
  return Number(exp) > Date.now();
}

/** Sign a token out for good (until it would have expired anyway). */
function revokeToken(token: string): void {
  if (!verifyToken(token)) return;
  const [exp, sig] = token.split(".");
  const now = Date.now();
  for (const [s, e] of revokedTokens) if (e <= now) revokedTokens.delete(s);
  revokedTokens.set(sig, Number(exp));
}

function safeCompare(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function bearer(req: express.Request): string {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

function requireInstructor(req: express.Request, res: express.Response): boolean {
  if (!verifyToken(bearer(req))) {
    res.status(401).json({ error: "Instructor sign-in required." });
    return false;
  }
  return true;
}

// In-memory request limits, by key. The counting is shared with the Worker
// (src/lib/rate-limit.ts): finished windows are dropped and the table is
// capped in size, so it can't grow without bound.
let rateTable: RateTable = {};
/** Count one request against `key`; true when it is over the limit. */
function isRateLimited(key: string, limit: number, windowMs: number): boolean {
  const result = recordHit(rateTable, key, limit, windowMs, Date.now());
  rateTable = result.table;
  return result.limited;
}

// ---------------------------------------------------------------------------
// In-memory session store. Replaces Firestore for the host/join/play loop, so
// no Firebase security rules are involved.
// NOTE: state lives in this single process — rooms reset on restart and are not
// shared across multiple server instances. Fine for a classroom run on one
// server; use a shared store (Redis/DB) if you scale horizontally.
// ---------------------------------------------------------------------------
interface HistoryEntry {
  // `id` and `concept` are what the metrics item-analysis groups by, so keep
  // this in step with MetricsHistoryEntry in src/lib/metrics.ts.
  question?: { id?: string; question?: string; concept?: string; difficulty?: string };
  correct?: boolean;
  timeTaken?: number;
}
interface Player {
  id: string;
  token: string;
  name: string;
  score: number;
  history: HistoryEntry[];
  /** Game-show mode only: which team this player plays for. */
  teamId?: string;
  /** Quiz mode only: which question this player is on. */
  quiz?: QuizProgress;
}
interface Room {
  code: string;
  status: "waiting" | "started" | "finished";
  /**
   * "quiz" is the original everyone-answers mode; "gameshow" is team play on
   * the wheel; "closecall" is closest-guess-without-going-over.
   */
  mode: "quiz" | "gameshow" | "closecall";
  difficulty: string;
  questionCount: number;
  timePerQuestion: number;
  endTime: number;
  hostName: string;
  createdAt: number;
  players: Map<string, Player>;
  /** Present only in game-show mode. */
  gameshow?: GameShowState;
  /** Present only in Close Call mode. */
  closecall?: CloseCallState;
  /** Question ids already used this game, so spins don't repeat them. */
  usedQuestionIds?: string[];
  /**
   * Quiz mode: the questions for this session, chosen and ordered when it
   * starts. Kept on the room, with answers, so grading is unaffected by edits
   * to the bank mid-session.
   */
  quizQuestions?: Question[];
}

const rooms = new Map<string, Room>();
/** Questions on screen in a live game: the solo check won't reveal them. */
let liveLocks: LiveLocks = {};
let questionBank: Question[] = CYBER_QUESTIONS.map((q) => ({ ...q }));

/** Sessions delete themselves this long after creation (shared with the Worker). */
const ROOM_TTL_MS = SESSION_RETENTION_MS;
function sweepRooms() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.createdAt > ROOM_TTL_MS) rooms.delete(code);
  }
}

function newCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let code = "";
  do {
    code = "";
    for (let i = 0; i < 6; i++) {
      code += alphabet[crypto.randomInt(alphabet.length)];
    }
  } while (rooms.has(code));
  return code;
}

function publicRoom(room: Room) {
  return {
    code: room.code,
    status: room.status,
    mode: room.mode,
    difficulty: room.difficulty,
    questionCount: room.questionCount,
    timePerQuestion: room.timePerQuestion,
    endTime: room.endTime,
    hostName: room.hostName,
    players: [...room.players.values()]
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        teamId: p.teamId,
        // Quiz: how many questions this player has answered (a count only).
        ...(room.mode === "quiz" ? { answered: p.quiz?.index ?? 0 } : {}),
      }))
      .sort((a, b) => b.score - a.score),
    // Quiz: how many questions each player gets, once they are chosen.
    quizTotal: room.mode === "quiz" ? room.quizQuestions?.length : undefined,
    // Game-show state, including the question currently in play. The correct
    // answer is never sent — answers are graded server-side.
    gameshow: room.gameshow
      ? { ...room.gameshow, question: publicQuestion(room.code, room.gameshow.questionId) }
      : undefined,
    // Close Call: no answer and no guess values until the host reveals.
    closecall: room.closecall ? closeCallView(room.closecall, CLOSE_CALL_ITEMS) : undefined,
  };
}

/** The in-play question, stripped of its answer key. */
function publicQuestion(code: string, questionId: string | null) {
  if (!questionId) return null;
  const q = questionBank.find((x) => x.id === questionId);
  if (!q) return null;
  // Seeded so the option order is stable across polls of the same question.
  return toPublicQuestion(q, `${code}:${q.id}`);
}

/** Pick a question for a spin, avoiding ones already used this game. */
function pickGameShowQuestion(room: Room): Question | null {
  const used = new Set(room.usedQuestionIds ?? []);
  let pool = questionBank.filter((q) => !used.has(q.id));
  if (room.difficulty !== "all") {
    const byDifficulty = pool.filter((q) => q.difficulty === room.difficulty);
    if (byDifficulty.length > 0) pool = byDifficulty;
  }
  // Every question used — recycle rather than stall the game.
  if (pool.length === 0) {
    room.usedQuestionIds = [];
    pool = questionBank;
  }
  if (pool.length === 0) return null;
  return pool[crypto.randomInt(pool.length)];
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

async function startServer() {
  const app = express();
  // Delete expired sessions even when nobody creates or lists one.
  setInterval(sweepRooms, 10 * 60 * 1000).unref();
  const PORT = Number(process.env.PORT) || 3000;

  // Behind a proxy (Cloud Run, a load balancer), set TRUST_PROXY=1 so req.ip
  // and the sign-in rate limiter see the real client address. Without a
  // proxy it must stay off: otherwise anyone can send a made-up
  // X-Forwarded-For header and get a fresh set of sign-in attempts each time.
  const trustProxy = Number(process.env.TRUST_PROXY) || 0;
  if (trustProxy > 0) app.set("trust proxy", trustProxy);

  // Security headers. The Content-Security-Policy matches public/_headers (the
  // live site). It's off in development, where Vite's hot reload injects
  // inline scripts and opens its own WebSocket.
  const production = process.env.NODE_ENV === "production";
  app.use(
    helmet({
      contentSecurityPolicy: production
        ? {
            useDefaults: false,
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "https:", "data:", "blob:"],
              fontSrc: ["'self'", "data:"],
              connectSrc: ["'self'"],
              workerSrc: ["'self'", "blob:"],
              mediaSrc: ["'self'", "data:", "blob:"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: ["'none'"],
              upgradeInsecureRequests: [],
            },
          }
        : false,
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );
  app.use(express.json({ limit: "500kb" }));

  // API replies carry class rosters, scores and (for an instructor) the
  // answer key. None of it should be kept by a browser or anything in between.
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // ---- Auth -------------------------------------------------------------
  app.post("/api/auth/login", (req, res) => {
    // 5 attempts a minute from one address (one /64 for IPv6).
    const ip = rateKeyForAddress(req.ip);
    if (isRateLimited(`login:${ip}`, 5, 60 * 1000)) {
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }
    if (!APP_PASSWORD) {
      return res.status(503).json({
        error: "Instructor sign-in is not configured. Set APP_PASSWORD on the server.",
      });
    }
    // And a cap on wrong passwords from everyone together, which someone with
    // many addresses can't spread their guesses around.
    if (isOverLimit(rateTable, FAILED_SIGN_IN_KEY, FAILED_SIGN_IN_LIMIT, Date.now())) {
      return res.status(429).json({ error: SIGN_IN_PAUSED_MESSAGE });
    }
    const { password } = req.body ?? {};
    if (typeof password !== "string" || !safeCompare(password, APP_PASSWORD)) {
      isRateLimited(FAILED_SIGN_IN_KEY, FAILED_SIGN_IN_LIMIT, FAILED_SIGN_IN_WINDOW_MS);
      return res.status(401).json({ error: "Incorrect password." });
    }
    res.json({ token: createToken() });
  });

  /** Sign out: the token stops working on the server, not just in the browser. */
  app.post("/api/auth/logout", (req, res) => {
    revokeToken(bearer(req));
    res.json({ ok: true });
  });

  // ---- Question bank ----------------------------------------------------
  // Students get the bank without its answer key and with options shuffled.
  // Only a signed-in instructor (who edits the bank) gets the full records.
  app.get("/api/questions", (req, res) => {
    if (verifyToken(bearer(req))) return res.json({ questions: questionBank });
    res.json({ questions: questionBank.map((q) => toPublicQuestion(q)) });
  });

  // Grade one answer for solo practice. Nothing is recorded — solo play has
  // no score on the server — but it keeps the key out of the browser.
  app.post("/api/questions/check", (req, res) => {
    const { questionId, answer } = req.body ?? {};
    const question = questionBank.find((q) => q.id === questionId);
    if (!question) return res.status(404).json({ error: "Question not found." });
    // A question on screen in a live game: don't hand out its answer.
    if (isLocked(liveLocks, question.id, Date.now())) {
      return res.status(423).json({ error: LIVE_LOCK_MESSAGE, locked: true });
    }
    res.json(revealAnswer(question, answer));
  });

  // A solo-practice hint: one wrong option to cross out. Under the same lock
  // as grading, so it gives nothing away about a question on screen in class.
  app.post("/api/questions/hint", (req, res) => {
    const { questionId } = req.body ?? {};
    const question = questionBank.find((q) => q.id === questionId);
    if (!question) return res.status(404).json({ error: "Question not found." });
    if (isLocked(liveLocks, question.id, Date.now())) {
      return res.status(423).json({ error: LIVE_LOCK_MESSAGE, locked: true });
    }
    res.json(hintFor(question));
  });

  // Restore the built-in bank. The built-in questions live on the server
  // only, so the client can no longer send them back itself.
  app.post("/api/questions/reset", (req, res) => {
    if (!requireInstructor(req, res)) return;
    questionBank = CYBER_QUESTIONS.map((q) => ({ ...q }));
    res.json({ questions: questionBank });
  });

  // Replace the whole bank. Every question is checked first, so a bank with
  // its answers stripped (the copy students get) can't be saved over the key.
  app.put("/api/questions", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const checked = validateBank(req.body?.questions);
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error });
    questionBank = checked.value;
    res.json({ questions: questionBank });
  });

  // Add, edit and remove one question at a time. Each returns the bank as it
  // now stands, so the admin screen shows exactly what the server holds.
  app.post("/api/questions", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const result = addQuestion(questionBank, req.body?.question);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    questionBank = result.value.bank;
    res.status(201).json({ question: result.value.question, questions: questionBank });
  });

  app.put("/api/questions/:id", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const result = updateQuestion(questionBank, req.params.id, req.body?.question);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    questionBank = result.value.bank;
    res.json({ question: result.value.question, questions: questionBank });
  });

  app.delete("/api/questions/:id", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const result = removeQuestion(questionBank, req.params.id);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    questionBank = result.value.bank;
    res.json({ question: result.value.question, questions: questionBank });
  });

  // ---- Sessions ---------------------------------------------------------
  app.post("/api/session", (req, res) => {
    if (!requireInstructor(req, res)) return;
    sweepRooms();
    const { difficulty, questionCount, timePerQuestion, hostName, mode, teamCount, rounds } = req.body ?? {};
    const code = newCode();
    const gameshowMode = mode === "gameshow";
    const closeCallMode = mode === "closecall";
    rooms.set(code, {
      code,
      status: "waiting",
      mode: gameshowMode ? "gameshow" : closeCallMode ? "closecall" : "quiz",
      difficulty: ["all", "easy", "medium", "hard"].includes(difficulty) ? difficulty : "all",
      questionCount: Number(questionCount) || 10,
      timePerQuestion: normalizeTimePerQuestion(timePerQuestion),
      endTime: 0,
      hostName: typeof hostName === "string" && hostName ? hostName.slice(0, 50) : "Instructor",
      createdAt: Date.now(),
      players: new Map(),
      gameshow: gameshowMode ? createGameShowState(Number(teamCount) || 2, Number(rounds) || undefined) : undefined,
      closecall: closeCallMode ? createCloseCallState(CLOSE_CALL_ITEMS, Number(questionCount)) : undefined,
      usedQuestionIds: [],
    });
    res.json({ code });
  });

  app.get("/api/sessions", (req, res) => {
    if (!requireInstructor(req, res)) return;
    sweepRooms();
    const list = [...rooms.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        code: r.code,
        status: r.status,
        mode: r.mode,
        difficulty: r.difficulty,
        playerCount: r.players.size,
        createdAt: r.createdAt,
      }));
    res.json({ sessions: list });
  });

  app.get("/api/session/:code", (req, res) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    res.json(publicRoom(room));
  });

  app.post("/api/session/:code/join", (req, res) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found. Check the code." });
    if (room.status === "finished") {
      return res.status(409).json({ error: "This session has already ended." });
    }
    // At most 60 joins a minute from one network address: plenty for a class
    // sharing a school connection, but it stops a script flooding a session.
    if (isRateLimited(`join:${rateKeyForAddress(req.ip)}`, 60, 60 * 1000)) {
      return res.status(429).json({ error: "Lots of people are joining from this network. Wait a minute and try again." });
    }
    const name = normalizeDisplayName(req.body?.name);
    if (!name) {
      return res.status(400).json({ error: "A name is required." });
    }
    if (!isAllowedName(name)) {
      return res.status(400).json({ error: NAME_NOT_ALLOWED });
    }
    if (room.players.size >= 200) {
      return res.status(409).json({ error: "This session is full." });
    }
    const id = crypto.randomUUID();
    const token = crypto.randomBytes(16).toString("hex");

    // In game-show mode put the player on the smallest team so sides stay even.
    let teamId: string | undefined;
    if (room.mode === "gameshow" && room.gameshow) {
      const sizes: Record<string, number> = {};
      for (const p of room.players.values()) {
        if (p.teamId) sizes[p.teamId] = (sizes[p.teamId] ?? 0) + 1;
      }
      teamId = assignTeam(room.gameshow.teams, sizes);
    }

    room.players.set(id, { id, token, name, score: 0, history: [], teamId });
    res.json({ playerId: id, playerToken: token, teamId, room: publicRoom(room) });
  });

  /**
   * A student leaves before the session starts (they joined the wrong class),
   * so they drop off the host's roster. Once it has started, their score and
   * answers stay part of the session's record.
   */
  app.post("/api/session/:code/leave", (req, res) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    const { playerId, playerToken } = req.body ?? {};
    const player = room.players.get(playerId);
    if (!player || !tokensMatch(playerToken, player.token)) return res.status(403).json({ error: "Invalid player." });
    if (room.status !== "waiting") return res.status(409).json({ error: "The session has already started." });
    room.players.delete(player.id);
    res.json({ ok: true });
  });

  /**
   * The instructor removes a player (e.g. an offensive name, or someone who
   * shouldn't be there). Their token stops working at once and their device
   * is sent back to the home page.
   */
  app.post("/api/session/:code/remove", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    const playerId = String(req.body?.playerId ?? "");
    if (!room.players.has(playerId)) return res.status(404).json({ error: "That player isn't in this session." });
    room.players.delete(playerId);
    if (room.closecall?.guesses[playerId] !== undefined) {
      const { [playerId]: _gone, ...guesses } = room.closecall.guesses;
      room.closecall = { ...room.closecall, guesses };
    }
    res.json(publicRoom(room));
  });

  // ---- Game show --------------------------------------------------------
  /** Host spins the wheel; hazards resolve at once, points put a question up. */
  app.post("/api/session/:code/spin", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "gameshow" || !room.gameshow) {
      return res.status(409).json({ error: "This session is not in game-show mode." });
    }
    if (room.gameshow.phase === "final") {
      return res.status(409).json({ error: "The game is over — every round has been played." });
    }
    if (room.gameshow.phase !== "idle") {
      return res.status(409).json({ error: "Finish the current turn before spinning again." });
    }

    const segment = spinWheel();
    const question = segment.kind === "points" ? pickGameShowQuestion(room) : null;
    if (question) {
      room.usedQuestionIds = [...(room.usedQuestionIds ?? []), question.id];
      liveLocks = addLock(liveLocks, question.id, Date.now() + LONG_LOCK_MS, Date.now());
    }
    room.gameshow = applySpin(room.gameshow, segment, question?.id ?? null);
    res.json(publicRoom(room));
  });

  /** A player on the active team answers the question in play. */
  app.post("/api/session/:code/answer", (req, res) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "gameshow" || !room.gameshow) {
      return res.status(409).json({ error: "This session is not in game-show mode." });
    }
    const { playerId, playerToken, answer } = req.body ?? {};
    const player = room.players.get(playerId);
    if (!player || !tokensMatch(playerToken, player.token)) {
      return res.status(403).json({ error: "Invalid player." });
    }
    if (room.gameshow.phase !== "question") {
      return res.status(409).json({ error: "There is no question to answer right now." });
    }
    const team = activeTeam(room.gameshow);
    if (!team || player.teamId !== team.id) {
      return res.status(403).json({ error: "It is not your team's turn." });
    }

    const question = questionBank.find((q) => q.id === room.gameshow!.questionId);
    if (!question) return res.status(409).json({ error: "Question is no longer available." });

    // Graded server-side so the answer key never reaches the client.
    const correct = gradeAnswer(question, answer);

    player.history.push({ question: { id: question.id, question: question.question, concept: question.concept, difficulty: question.difficulty }, correct, timeTaken: 0 });
    room.gameshow = applyAnswer(room.gameshow, correct);
    res.json({ correct, correctAnswer: question.correctAnswer, room: publicRoom(room) });
  });

  // ---- Close Call -------------------------------------------------------
  /** A player locks in (or changes) their guess for the current round. */
  app.post("/api/session/:code/closecall/guess", (req, res) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "closecall" || !room.closecall) {
      return res.status(409).json({ error: "This session is not a Close Call game." });
    }
    if (room.status !== "started") {
      return res.status(409).json({ error: "The game isn't running right now." });
    }
    const { playerId, playerToken, guess } = req.body ?? {};
    const player = room.players.get(playerId);
    if (!player || !tokensMatch(playerToken, player.token)) {
      return res.status(403).json({ error: "Invalid player." });
    }
    const result = submitGuess(room.closecall, player.id, guess);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    room.closecall = result.state;
    res.json({ guess: result.guess, room: publicRoom(room) });
  });

  /** Host closes guessing and reveals the answer; points go to the players. */
  app.post("/api/session/:code/closecall/reveal", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "closecall" || !room.closecall) {
      return res.status(409).json({ error: "This session is not a Close Call game." });
    }
    const item = CLOSE_CALL_ITEMS.find((i) => i.id === room.closecall!.itemIds[room.closecall!.index]);
    if (!item) return res.status(409).json({ error: "This round's item is no longer available." });
    const result = revealRound(room.closecall, item);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    room.closecall = result.state;
    for (const entry of result.result.entries) {
      const player = room.players.get(entry.playerId);
      if (!player) continue;
      player.score += entry.points;
      player.history.push({
        question: { id: item.id, question: item.prompt, concept: item.concept, difficulty: "medium" },
        correct: entry.points > 0,
        timeTaken: 0,
      });
    }
    res.json(publicRoom(room));
  });

  /** Host moves to the next item; after the last one the game ends. */
  app.post("/api/session/:code/closecall/next", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "closecall" || !room.closecall) {
      return res.status(409).json({ error: "This session is not a Close Call game." });
    }
    const result = nextRound(room.closecall);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    room.closecall = result.state;
    if (result.finished) {
      room.status = "finished";
      room.endTime = Date.now();
    }
    res.json(publicRoom(room));
  });

  /** Host hands play to the next team. */
  app.post("/api/session/:code/next-turn", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.mode !== "gameshow" || !room.gameshow) {
      return res.status(409).json({ error: "This session is not in game-show mode." });
    }
    // The turn is over: its question no longer needs hiding.
    if (room.gameshow.questionId) liveLocks = removeLock(liveLocks, room.gameshow.questionId);
    room.gameshow = nextTurn(room.gameshow);
    res.json(publicRoom(room));
  });

  app.post("/api/session/:code/settings", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.status !== "waiting") {
      return res.status(409).json({ error: "Settings can only change before the session starts." });
    }
    const { difficulty, questionCount, timePerQuestion } = req.body ?? {};
    if (["all", "easy", "medium", "hard"].includes(difficulty)) room.difficulty = difficulty;
    if (Number(questionCount) > 0) room.questionCount = Number(questionCount);
    // 0 is valid here — it selects the untimed accommodation.
    if (timePerQuestion !== undefined) {
      room.timePerQuestion = normalizeTimePerQuestion(timePerQuestion, room.timePerQuestion);
    }
    res.json(publicRoom(room));
  });

  app.post("/api/session/:code/start", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    if (room.status !== "waiting") {
      return res.status(409).json({ error: "This session has already started." });
    }
    const minutes = Math.min(120, Math.max(1, Number(req.body?.durationMinutes) || 5));
    room.status = "started";
    room.endTime = Date.now() + minutes * 60 * 1000;
    if (room.mode === "quiz") {
      room.quizQuestions = selectQuizQuestions(questionBank, room.difficulty, room.questionCount);
    }
    res.json({ endTime: room.endTime });
  });

  app.post("/api/session/:code/end", (req, res) => {
    if (!requireInstructor(req, res)) return;
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) return res.status(404).json({ error: "Session not found." });
    room.status = "finished";
    room.endTime = Date.now();
    res.json({ ok: true });
  });

  app.delete("/api/session/:code", (req, res) => {
    if (!requireInstructor(req, res)) return;
    rooms.delete(req.params.code.toUpperCase());
    res.json({ ok: true });
  });

  // ---- Live quiz ---------------------------------------------------------
  // The server serves each question, times it, grades the answer and keeps
  // the score. Clients used to report their own score and history; they no
  // longer can.
  const quizPlayer = (req: express.Request, res: express.Response) => {
    const room = rooms.get(req.params.code.toUpperCase());
    if (!room) {
      res.status(404).json({ error: "Session not found." });
      return null;
    }
    const { playerId, playerToken } = req.body ?? {};
    const player = room.players.get(playerId);
    if (!player || !tokensMatch(playerToken, player.token)) {
      res.status(403).json({ error: "Invalid player." });
      return null;
    }
    return { room, player };
  };

  /** Serve the player's current question and start its clock. */
  app.post("/api/session/:code/quiz/next", (req, res) => {
    const found = quizPlayer(req, res);
    if (!found) return;
    const now = Date.now();
    const result = serveQuizQuestion(found.room, found.player, now);
    const served = (result.body as { question?: { id: string } }).question;
    if (result.status === 200 && served) {
      liveLocks = addLock(liveLocks, served.id, quizLockUntil(now, found.room.timePerQuestion), now);
    }
    res.status(result.status).json(result.body);
  });

  /** Grade the player's answer to the question they were served. */
  app.post("/api/session/:code/quiz/answer", (req, res) => {
    const found = quizPlayer(req, res);
    if (!found) return;
    const result = answerQuizQuestion(found.room, found.player, req.body?.answer, Date.now());
    res.status(result.status).json(result.body);
  });

  /** The player's answer review: only once the session is over. */
  app.post("/api/session/:code/quiz/review", (req, res) => {
    const found = quizPlayer(req, res);
    if (!found) return;
    const result = quizReview(found.room, found.player, Date.now());
    res.status(result.status).json(result.body);
  });

  // ---- Metrics + AI -----------------------------------------------------
  /**
   * The players on record for reports, each tagged with their session code:
   * every session, or just one when `only` names it. Null when `only` names
   * a session that isn't on record.
   */
  const reportPlayers = (only?: string) => {
    sweepRooms();
    if (only && !rooms.has(only)) return null;
    return [...rooms.values()]
      .filter((r) => !only || r.code === only)
      .flatMap((r) => [...r.players.values()].map((p) => ({ ...p, session: r.code })));
  };
  const sessionCode = (value: unknown): string | undefined =>
    typeof value === "string" && /^[A-Za-z0-9]{1,12}$/.test(value) ? value.toUpperCase() : undefined;

  app.get("/api/metrics", (req, res) => {
    if (!requireInstructor(req, res)) return;
    // ?session=CODE narrows the report to one class.
    const players = reportPlayers(sessionCode(req.query.session));
    if (!players) return res.status(404).json({ error: "Session not found." });
    // aiConfigured lets the page say "not set up" instead of asking and failing.
    res.json({ ...computeMetrics(players), aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post("/api/metrics/analyze", async (req, res) => {
    try {
      if (!requireInstructor(req, res)) return;
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: "AI suggestions are not configured." });
      }
      if (isRateLimited("metrics", 10, 10 * 60 * 1000)) {
        return res.status(429).json({ error: "Too many requests. Try again later." });
      }
      // The server works out the numbers itself (never trusting what the
      // browser sends) and sends only class totals: no student names or ids.
      // The only thing taken from the request is which session to look at.
      const players = reportPlayers(sessionCode(req.body?.session));
      if (!players) return res.status(404).json({ error: "Session not found." });
      const metrics = anonymizeMetrics(computeMetrics(players));
      // Nothing answered yet: there is nothing to advise on, so don't ask.
      if (metrics.totalQuestionsAttempted === 0) return res.json({ suggestions: [] });
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `You are an expert instructional designer and game metric analyst. Based on the following metrics, suggest 3 practical improvements for the assessment or teaching plan.

Metrics:
${JSON.stringify(metrics, null, 2)}

Provide your analysis in JSON format with an array of "suggestions", each containing a "title" and "description".`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                  required: ["title", "description"],
                },
              },
            },
            required: ["suggestions"],
          },
        },
      });
      const suggestionsStr = response.text;
      if (!suggestionsStr) throw new Error("No response from AI");
      // Pass on only the titles and descriptions, not whatever came back.
      res.json({ suggestions: cleanSuggestions(JSON.parse(suggestionsStr)) });
    } catch (e) {
      console.error("Gemini Error:", e);
      res.status(500).json({ error: "Failed to fetch AI suggestions." });
    }
  });

  // ---- Static / Vite ----------------------------------------------------
  // In development this process also serves the project's source files
  // (through Vite), the answer key among them, so by default it answers only
  // on this computer. Set HOST=0.0.0.0 to open it to the network on purpose.
  // A production build serves only the built site, and hosting needs every
  // interface, so it keeps 0.0.0.0.
  const HOST = process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1");
  const localOnly = HOST === "127.0.0.1" || HOST === "localhost";

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Vite's live-reload socket has its own port and would otherwise
        // listen on every interface. (Left alone when live reload is off.)
        ...(localOnly && process.env.DISABLE_HMR !== "true" ? { hmr: { host: "127.0.0.1" } } : {}),
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://localhost:${PORT}${localOnly ? " (this computer only)" : ""}`);
    if (!APP_PASSWORD) {
      console.warn(
        "APP_PASSWORD is not set: instructor sign-in is disabled. Set it in the environment or in .env.",
      );
    }
  });
}

startServer();
