/// <reference types="@cloudflare/workers-types" />

// Cloudflare Pages Worker (Advanced mode). Serves the static client via the
// ASSETS binding and implements the same /api the Node server does, backed by
// Durable Objects instead of in-memory Maps.
import { Hono } from "hono";
import { RoomDO } from "./room-do";
import { GlobalDO } from "./global-do";
import { passwordMatches } from "./auth";
import { computeMetrics, anonymizeMetrics, cleanSuggestions } from "../lib/metrics";
import { toPublicQuestion, revealAnswer, hintFor } from "../lib/quiz";
import { LIVE_LOCK_MESSAGE } from "../lib/live-lock";
import type { Question } from "../constants";
import { SESSION_CODE_ALPHABET, SESSION_CODE_LENGTH, parseSessionCode } from "../lib/session-code";
import {
  FAILED_SIGN_IN_KEY,
  FAILED_SIGN_IN_LIMIT,
  FAILED_SIGN_IN_WINDOW_MS,
  SIGN_IN_PAUSED_MESSAGE,
  rateKeyForAddress,
} from "../lib/rate-limit";

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace;
  GLOBAL: DurableObjectNamespace;
  APP_PASSWORD?: string;
  GEMINI_API_KEY?: string;
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SESSION_CODE_LENGTH));
  let code = "";
  // 32 characters, so a byte maps onto them evenly.
  for (const b of bytes) code += SESSION_CODE_ALPHABET[b % SESSION_CODE_ALPHABET.length];
  return code;
}

// There is deliberately no built-in password. This repository is public, so
// any default written here is known to everyone; with the APP_PASSWORD secret
// unset, instructor sign-in is refused rather than falling back to one.
const password = (env: Env): string | null => env.APP_PASSWORD || null;
const globalStub = (env: Env) => env.GLOBAL.get(env.GLOBAL.idFromName("global"));
const roomStub = (env: Env, code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

function callDO(stub: DurableObjectStub, action: string, body?: unknown): Promise<Response> {
  return stub.fetch(`https://do/${action}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** SHA-256 of the password: lets GlobalDO tell when the password changes. */
async function passwordFingerprint(pw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rfc-password:${pw}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const bearerToken = (authHeader: string | undefined) =>
  authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : "";

/**
 * Tokens are signed and checked inside GlobalDO with a random secret that
 * never leaves it, so a token can't be used to guess the password, and a
 * signed-out token is refused.
 */
async function isInstructor(env: Env, authHeader: string | undefined): Promise<boolean> {
  const secret = password(env);
  const token = bearerToken(authHeader);
  if (!secret || !token) return false;
  const res = await callDO(globalStub(env), "auth:verify", { fingerprint: await passwordFingerprint(secret), token });
  return ((await res.json()) as { ok: boolean }).ok === true;
}

// Proxy a Durable Object's JSON Response straight back to the client.
const proxy = (res: Response) => new Response(res.body, res);

/**
 * A room reply may carry an internal `liveLock` instruction (lock the question
 * now on screen, or unlock a finished one). Apply it in GlobalDO, where the
 * solo answer check looks, and strip it before the reply goes to the browser.
 */
async function withLiveLock(env: Env, res: Response): Promise<Response> {
  if (!res.ok) return proxy(res);
  const body: any = await res.json();
  const instruction = body?.liveLock;
  if (instruction) {
    delete body.liveLock;
    if (instruction.lock) await callDO(globalStub(env), "live:lock", instruction.lock);
    if (instruction.unlock) await callDO(globalStub(env), "live:unlock", { id: instruction.unlock });
  }
  return Response.json(body, { status: res.status });
}

const app = new Hono<{ Bindings: Env }>();
const api = new Hono<{ Bindings: Env; Variables: { code: string } }>();

// API replies carry class rosters, scores and (for an instructor) the answer
// key. None of it should be kept by a browser or anything in between.
api.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

api.post("/auth/login", async (c) => {
  // 5 attempts a minute from one address (one /64 for IPv6).
  const ip = rateKeyForAddress(c.req.header("cf-connecting-ip"));
  const rl = await (
    await callDO(globalStub(c.env), "rate", { key: `login:${ip}`, limit: 5, windowMs: 60_000 })
  ).json<{ limited: boolean }>();
  if (rl.limited) return c.json({ error: "Too many attempts. Try again later." }, 429);
  const secret = password(c.env);
  if (!secret) {
    return c.json(
      { error: "Instructor sign-in is not configured. Set the APP_PASSWORD secret on the Worker." },
      503,
    );
  }
  // And a cap on wrong passwords from everyone together, which someone with
  // many addresses can't spread their guesses around.
  const failures = { key: FAILED_SIGN_IN_KEY, limit: FAILED_SIGN_IN_LIMIT, windowMs: FAILED_SIGN_IN_WINDOW_MS };
  const paused = await (
    await callDO(globalStub(c.env), "rate", { ...failures, peek: true })
  ).json<{ limited: boolean }>();
  if (paused.limited) return c.json({ error: SIGN_IN_PAUSED_MESSAGE }, 429);
  const { password: pw } = await c.req.json().catch(() => ({}) as any);
  if (typeof pw !== "string" || !(await passwordMatches(pw, secret))) {
    await callDO(globalStub(c.env), "rate", failures);
    return c.json({ error: "Incorrect password." }, 401);
  }
  const issued = await callDO(globalStub(c.env), "auth:issue", { fingerprint: await passwordFingerprint(secret) });
  return c.json({ token: ((await issued.json()) as { token: string }).token });
});

/** Sign out: the token is refused from now on, not just forgotten by the browser. */
api.post("/auth/logout", async (c) => {
  const secret = password(c.env);
  const token = bearerToken(c.req.header("Authorization"));
  if (secret && token) {
    await callDO(globalStub(c.env), "auth:revoke", { fingerprint: await passwordFingerprint(secret), token });
  }
  return c.json({ ok: true });
});

/**
 * The players on record for reports, each tagged with their session code:
 * every session, or just one when `only` names it. Null when `only` names a
 * session that isn't on record (deleted, or expired). Server-side only.
 */
async function reportPlayers(env: Env, only?: string): Promise<any[] | null> {
  const { rooms } = await (await callDO(globalStub(env), "rooms:list")).json<{ rooms: { code: string }[] }>();
  const players: any[] = [];
  let found = !only;
  for (const { code } of rooms) {
    if (only && code !== only) continue;
    const res = await callDO(roomStub(env, code), "metrics");
    if (res.ok) {
      found = true;
      players.push(...((await res.json()) as any).players.map((p: any) => ({ ...p, session: code })));
    } else if (res.status === 404) await callDO(globalStub(env), "rooms:remove", { code });
  }
  return found ? players : null;
}

/** A session code from a query string or request body, or undefined. */
function sessionCode(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9]{1,12}$/.test(value) ? value.toUpperCase() : undefined;
}

/** The full bank, answers included. Never returned to a student as-is. */
async function fullBank(env: Env): Promise<Question[]> {
  const res = await callDO(globalStub(env), "questions:get");
  return ((await res.json()) as { questions: Question[] }).questions ?? [];
}

// Students get the bank without its answer key and with options shuffled.
// Only a signed-in instructor (who edits the bank) gets the full records.
api.get("/questions", async (c) => {
  const questions = await fullBank(c.env);
  if (await isInstructor(c.env, c.req.header("Authorization"))) return c.json({ questions });
  return c.json({ questions: questions.map((q) => toPublicQuestion(q)) });
});

// Grade one answer for solo practice. Nothing is recorded — solo play has no
// score on the server — but it keeps the key out of the browser.
api.post("/questions/check", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  const question = (await fullBank(c.env)).find((q) => q.id === body.questionId);
  if (!question) return c.json({ error: "Question not found." }, 404);
  // A question on screen in a live game: don't hand out its answer.
  const { locked } = await (await callDO(globalStub(c.env), "live:check", { id: question.id })).json<{ locked: boolean }>();
  if (locked) return c.json({ error: LIVE_LOCK_MESSAGE, locked: true }, 423);
  return c.json(revealAnswer(question, body.answer));
});

// A solo-practice hint: one wrong option to cross out. Under the same lock as
// grading, so it gives nothing away about a question on screen in class.
api.post("/questions/hint", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  const question = (await fullBank(c.env)).find((q) => q.id === body.questionId);
  if (!question) return c.json({ error: "Question not found." }, 404);
  const { locked } = await (await callDO(globalStub(c.env), "live:check", { id: question.id })).json<{ locked: boolean }>();
  if (locked) return c.json({ error: LIVE_LOCK_MESSAGE, locked: true }, 423);
  return c.json(hintFor(question));
});

// Restore the built-in bank. The built-in questions live on the server only,
// so the client can no longer send them back itself.
api.post("/questions/reset", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return proxy(await callDO(globalStub(c.env), "questions:reset", {}));
});

// Replace the whole bank. The Durable Object checks every question first.
api.put("/questions", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(globalStub(c.env), "questions:set", { questions: body.questions }));
});

// Add, edit and remove one question at a time. The change happens inside the
// Durable Object, so two instructors editing at once can't overwrite each other.
api.post("/questions", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(globalStub(c.env), "questions:add", { question: body.question }));
});

api.put("/questions/:id", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(
    await callDO(globalStub(c.env), "questions:update", { id: c.req.param("id"), question: body.question }),
  );
});

api.delete("/questions/:id", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return proxy(await callDO(globalStub(c.env), "questions:delete", { id: c.req.param("id") }));
});

// A session address must carry something that could be a session code. This
// runs before any room is looked up, so junk addresses never wake a Durable
// Object, and the routes below always see the code in capitals.
const requireSessionCode = async (c: any, next: () => Promise<void>) => {
  const code = parseSessionCode(c.req.param("code"));
  if (!code) return c.json({ error: "Session not found." }, 404);
  c.set("code", code);
  await next();
};
api.use("/session/:code", requireSessionCode);
api.use("/session/:code/*", requireSessionCode);

api.post("/session", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  const code = newCode();

  // Every room serves and grades its own questions, so hand it a snapshot of
  // the question bank (which otherwise lives in GlobalDO) at creation time.
  const questions = await fullBank(c.env);

  // The generated code and the server's bank go last, so nothing in the
  // request can replace them.
  await callDO(roomStub(c.env, code), "create", { ...body, code, questions });
  await callDO(globalStub(c.env), "rooms:add", { code });
  return c.json({ code });
});

api.get("/sessions", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const { rooms } = await (await callDO(globalStub(c.env), "rooms:list")).json<{
    rooms: { code: string; createdAt: number }[];
  }>();
  const sessions: any[] = [];
  for (const { code, createdAt } of rooms) {
    const res = await callDO(roomStub(c.env, code), "state");
    if (res.ok) {
      const r: any = await res.json();
      sessions.push({
        code,
        status: r.status,
        mode: r.mode,
        difficulty: r.difficulty,
        playerCount: r.players.length,
        createdAt,
      });
    } else if (res.status === 404) {
      // Expired and deleted (retention), so forget it here too.
      await callDO(globalStub(c.env), "rooms:remove", { code });
    }
  }
  sessions.sort((a, b) => b.createdAt - a.createdAt);
  return c.json({ sessions });
});

api.get("/session/:code", async (c) =>
  proxy(await callDO(roomStub(c.env, c.get("code")), "state")),
);

api.post("/session/:code/join", async (c) => {
  // At most 60 joins a minute from one network address: plenty for a class
  // sharing a school connection, but it stops a script flooding a session.
  const ip = rateKeyForAddress(c.req.header("cf-connecting-ip"));
  const rl = await (
    await callDO(globalStub(c.env), "rate", { key: `join:${ip}`, limit: 60, windowMs: 60_000 })
  ).json<{ limited: boolean }>();
  if (rl.limited) {
    return c.json({ error: "Lots of people are joining from this network. Wait a minute and try again." }, 429);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "join", body));
});

// The instructor removes a player from a session.
api.post("/session/:code/remove", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "remove", { playerId: body.playerId }));
});

// A student leaves before the session starts; the Durable Object checks their token.
api.post("/session/:code/leave", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "leave", body));
});

api.post("/session/:code/settings", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "settings", body));
});

api.post("/session/:code/start", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "start", body));
});

api.post("/session/:code/end", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return proxy(await callDO(roomStub(c.env, c.get("code")), "end", {}));
});

// ---- Game show ---------------------------------------------------------
api.post("/session/:code/spin", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return withLiveLock(c.env, await callDO(roomStub(c.env, c.get("code")), "spin", {}));
});

api.post("/session/:code/next-turn", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return withLiveLock(c.env, await callDO(roomStub(c.env, c.get("code")), "next-turn", {}));
});

// ---- Close Call ----------------------------------------------------------
// Players guess directly (the Durable Object checks their token); only the
// host can reveal a round or move on.
api.post("/session/:code/closecall/guess", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "closecall-guess", body));
});

api.post("/session/:code/closecall/reveal", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return proxy(await callDO(roomStub(c.env, c.get("code")), "closecall-reveal", {}));
});

api.post("/session/:code/closecall/next", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  return proxy(await callDO(roomStub(c.env, c.get("code")), "closecall-next", {}));
});

// Players answer directly — the Durable Object checks the player token and
// that it is actually their team's turn.
api.post("/session/:code/answer", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "answer", body));
});

api.delete("/session/:code", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  const code = c.get("code");
  await callDO(roomStub(c.env, code), "destroy", {});
  await callDO(globalStub(c.env), "rooms:remove", { code });
  return c.json({ ok: true });
});

// ---- Live quiz -----------------------------------------------------------
// Players call these directly — the Durable Object checks the player token,
// serves and times each question, grades the answer and keeps the score.
api.post("/session/:code/quiz/next", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return withLiveLock(c.env, await callDO(roomStub(c.env, c.get("code")), "quiz-next", body));
});

api.post("/session/:code/quiz/review", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "quiz-review", body));
});

api.post("/session/:code/quiz/answer", async (c) => {
  const body = await c.req.json().catch(() => ({}) as any);
  return proxy(await callDO(roomStub(c.env, c.get("code")), "quiz-answer", body));
});

api.get("/metrics", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  // ?session=CODE narrows the report to one class.
  const players = await reportPlayers(c.env, sessionCode(c.req.query("session")));
  if (!players) return c.json({ error: "Session not found." }, 404);
  // aiConfigured lets the page say "not set up" instead of asking and failing.
  return c.json({ ...computeMetrics(players), aiConfigured: Boolean(c.env.GEMINI_API_KEY) });
});

api.post("/metrics/analyze", async (c) => {
  if (!(await isInstructor(c.env, c.req.header("Authorization")))) {
    return c.json({ error: "Instructor sign-in required." }, 401);
  }
  if (!c.env.GEMINI_API_KEY) return c.json({ error: "AI suggestions are not configured." }, 503);
  // 10 requests per 10 minutes, as on the Node server: each one costs money.
  const rl = await (
    await callDO(globalStub(c.env), "rate", { key: "metrics-ai", limit: 10, windowMs: 10 * 60_000 })
  ).json<{ limited: boolean }>();
  if (rl.limited) return c.json({ error: "Too many requests. Try again later." }, 429);
  // Work the numbers out here (never trusting what the browser sends) and
  // send only class totals to the AI: no student names or ids. The only thing
  // taken from the request is which session to look at.
  const body = await c.req.json().catch(() => ({}) as any);
  const players = await reportPlayers(c.env, sessionCode(body?.session));
  if (!players) return c.json({ error: "Session not found." }, 404);
  const metrics = anonymizeMetrics(computeMetrics(players));
  // Nothing answered yet: there is nothing to advise on, so don't ask.
  if (metrics.totalQuestionsAttempted === 0) return c.json({ suggestions: [] });
  try {
    const res = await fetch(
      // The key goes in a header, not the address: addresses end up in logs.
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": c.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an expert instructional designer and game metric analyst. Based on the following metrics, suggest 3 practical improvements for the assessment or teaching plan.\n\nMetrics:\n${JSON.stringify(metrics, null, 2)}\n\nProvide your analysis in JSON format with an array of "suggestions", each containing a "title" and "description".`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                suggestions: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: { title: { type: "STRING" }, description: { type: "STRING" } },
                    required: ["title", "description"],
                  },
                },
              },
              required: ["suggestions"],
            },
          },
        }),
      },
    );
    const data: any = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("No response from AI");
    // Pass on only the titles and descriptions, not whatever came back.
    return c.json({ suggestions: cleanSuggestions(JSON.parse(text)) });
  } catch (e) {
    console.error("Gemini error:", e);
    return c.json({ error: "Failed to fetch AI suggestions." }, 500);
  }
});

// An /api address that doesn't exist is a JSON 404, not the app's HTML.
api.all("*", (c) => c.json({ error: "Not found." }, 404));

// Security headers on every response the Worker itself produces (the API).
// Static files get the same set from public/_headers.
app.use("*", async (c, next) => {
  await next();
  // Copy first: responses from the assets binding have read-only headers.
  c.res = new Response(c.res.body, c.res);
  const h = c.res.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("X-Frame-Options", "DENY");
  // JSON never needs to load anything or be framed.
  if (!h.has("Content-Security-Policy")) h.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
});

app.route("/api", api);

// Everything else is a static asset served by Pages.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
export { RoomDO, GlobalDO };
