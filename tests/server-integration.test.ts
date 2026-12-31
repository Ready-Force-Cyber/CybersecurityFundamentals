import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { CYBER_QUESTIONS } from "../src/server-data/question-bank";

// Black-box integration tests: spawn the real server.ts (via tsx) as a child
// process on a dedicated test port, then exercise it purely over HTTP — no
// imports from server.ts, so this proves the actual running server behaves
// correctly end to end.

const require = createRequire(import.meta.url);
// tsx's package.json "exports" map blocks resolving "tsx/dist/cli.mjs"
// directly, so resolve the (exported) package.json and join the known
// relative path ourselves instead of going through module resolution.
const TSX_CLI = path.join(path.dirname(require.resolve("tsx/package.json")), "dist", "cli.mjs");
const REPO_ROOT = path.resolve(__dirname, "..");
const PORT = 3799;
const BASE = `http://localhost:${PORT}`;
const TEST_PASSWORD = "integration-test-pw";

let child: ChildProcess;

async function waitForServer(timeoutMs = 20_000) {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/questions`);
      if (res.ok) return;
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not become ready within ${timeoutMs}ms: ${lastError}`);
}

async function login(ip: string, password = TEST_PASSWORD) {
  return fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: JSON.stringify({ password }),
  });
}

function authHeaders(token: string) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  child = spawn(
    process.execPath,
    [TSX_CLI, "server.ts"],
    {
      cwd: REPO_ROOT,
      // TRUST_PROXY: these tests vary X-Forwarded-For to act as different
      // clients, as a real proxy would set it.
      env: { ...process.env, PORT: String(PORT), APP_PASSWORD: TEST_PASSWORD, DISABLE_HMR: "true", TRUST_PROXY: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  await waitForServer();
}, 30_000);

afterAll(() => {
  child?.kill();
});

describe("GET /api/questions", () => {
  it("serves the question bank without authentication", async () => {
    const res = await fetch(`${BASE}/api/questions`);
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.questions).toHaveLength(CYBER_QUESTIONS.length);
  });
});

describe("answer key exposure", () => {
  it("serves students the bank without answers or explanations", async () => {
    const res = await fetch(`${BASE}/api/questions`);
    const { questions } = (await res.json()) as { questions: any[] };
    expect(questions).toHaveLength(CYBER_QUESTIONS.length);
    for (const q of questions) {
      expect(q).not.toHaveProperty("correctAnswer");
      expect(q).not.toHaveProperty("explanation");
    }
    // Nothing from the key may appear anywhere in the response.
    const raw = JSON.stringify(questions);
    for (const q of CYBER_QUESTIONS) expect(raw).not.toContain(q.explanation);
  });

  it("serves a signed-in instructor the full bank, to edit", async () => {
    const { token } = (await (await login("10.0.0.7")).json()) as { token: string };
    const res = await fetch(`${BASE}/api/questions`, { headers: authHeaders(token) });
    const { questions } = (await res.json()) as { questions: any[] };
    expect(questions[0]).toHaveProperty("correctAnswer");
    expect(questions[0]).toHaveProperty("explanation");
  });

  it("grades a solo-practice answer on the server", async () => {
    const q = CYBER_QUESTIONS[0];
    const check = (body: object) =>
      fetch(`${BASE}/api/questions/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const right: any = await (await check({ questionId: q.id, answer: q.correctAnswer })).json();
    expect(right).toEqual({ correct: true, correctAnswer: q.correctAnswer, explanation: q.explanation });

    const wrong: any = await (await check({ questionId: q.id, answer: "nope" })).json();
    expect(wrong.correct).toBe(false);

    expect((await check({ questionId: "no-such-question", answer: "x" })).status).toBe(404);
  });

  it("gives a solo-practice hint: one wrong option, never the answer", async () => {
    const q = CYBER_QUESTIONS[0];
    const ask = (questionId: string) =>
      fetch(`${BASE}/api/questions/hint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId }),
      });

    const hint: any = await (await ask(q.id)).json();
    expect(q.options).toContain(hint.remove);
    expect(hint.remove).not.toBe(q.correctAnswer);
    expect(Object.keys(hint)).toEqual(["remove"]);
    expect(((await (await ask(q.id)).json()) as any).remove).toBe(hint.remove);

    expect((await ask("no-such-question")).status).toBe(404);
  });

  it("only lets an instructor reset the bank", async () => {
    const res = await fetch(`${BASE}/api/questions/reset`, { method: "POST" });
    expect(res.status).toBe(401);
  });
});

describe("question bank editing", () => {
  const newQuestion = {
    concept: "integrity",
    difficulty: "easy",
    question: "A file's checksum changed after download. What does that suggest?",
    options: ["The file was altered", "The file is faster", "The file is encrypted", "Nothing at all"],
    correctAnswer: "The file was altered",
    explanation: "A different checksum means the contents are not what was published.",
  };

  it("adds, edits and removes one question, and the bank reflects each change", async () => {
    const send = (path: string, method: string, body?: unknown, token?: string) =>
      fetch(`${BASE}${path}`, {
        method,
        headers: token ? authHeaders(token) : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    expect((await send("/api/questions", "POST", { question: newQuestion })).status).toBe(401);
    const { token } = (await (await login("10.0.0.31")).json()) as { token: string };
    const startCount = ((await (await send("/api/questions", "GET", undefined, token)).json()) as any).questions.length;

    const added = await send("/api/questions", "POST", { question: newQuestion }, token);
    expect(added.status).toBe(201);
    const { question } = (await added.json()) as any;

    const bank: any = await (await send("/api/questions", "GET", undefined, token)).json();
    expect(bank.questions).toHaveLength(startCount + 1);
    expect(bank.questions.find((q: any) => q.id === question.id).correctAnswer).toBe("The file was altered");

    const edited = await send(`/api/questions/${question.id}`, "PUT", { question: { ...newQuestion, difficulty: "medium" } }, token);
    expect(((await edited.json()) as any).question.difficulty).toBe("medium");

    const refused = await send("/api/questions", "POST", { question: { ...newQuestion, options: ["Only one"] } }, token);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as any).error).toMatch(/at least two/);

    const removed = await send(`/api/questions/${question.id}`, "DELETE", undefined, token);
    expect(removed.status).toBe(200);
    const after: any = await (await send("/api/questions", "GET", undefined, token)).json();
    expect(after.questions).toHaveLength(startCount);
    expect(after.questions.some((q: any) => q.id === question.id)).toBe(false);
  });

  it("keeps a reviewed mark for instructors, hides it from students, and clears it on an edit", async () => {
    const { token } = (await (await login("10.0.0.32")).json()) as { token: string };
    const send = (path: string, method: string, body?: unknown, auth = true) =>
      fetch(`${BASE}${path}`, {
        method,
        headers: auth ? authHeaders(token) : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const { question } = (await (await send("/api/questions", "POST", { question: newQuestion })).json()) as any;
    try {
      const marked = await send(`/api/questions/${question.id}`, "PUT", { question: { ...question, reviewed: true } });
      expect(((await marked.json()) as any).question.reviewed).toBe(true);

      const instructorCopy: any = await (await send("/api/questions", "GET")).json();
      expect(instructorCopy.questions.find((q: any) => q.id === question.id).reviewed).toBe(true);
      const studentCopy = await (await send("/api/questions", "GET", undefined, false)).text();
      expect(studentCopy).not.toContain("reviewed");

      const edited = await send(`/api/questions/${question.id}`, "PUT", {
        question: { ...question, reviewed: true, explanation: "A reworded explanation." },
      });
      expect("reviewed" in ((await edited.json()) as any).question).toBe(false);
    } finally {
      await send(`/api/questions/${question.id}`, "DELETE");
    }
  });
});

describe("POST /api/auth/login", () => {
  it("rejects an incorrect password", async () => {
    const res = await login("10.0.0.1", "definitely-wrong");
    expect(res.status).toBe(401);
  });

  it("issues a signed token for the correct password", async () => {
    const res = await login("10.0.0.2");
    expect(res.status).toBe(200);
    const { token }: any = await res.json();
    expect(token).toMatch(/^\d+\.[0-9a-f]{64}$/);
  });

  it("rate-limits after 5 attempts per IP within a minute", async () => {
    const ip = "10.0.0.3";
    for (let i = 0; i < 5; i++) {
      const res = await login(ip, "wrong");
      expect(res.status).toBe(401);
    }
    const sixth = await login(ip, "wrong");
    expect(sixth.status).toBe(429);

    // Even the correct password is blocked once the bucket is exhausted.
    const stillBlocked = await login(ip, TEST_PASSWORD);
    expect(stillBlocked.status).toBe(429);
  });
});

describe("signing out", () => {
  it("revokes the token on the server, so it stops working at once", async () => {
    const { token } = (await (await login("10.0.0.51")).json()) as { token: string };
    expect((await fetch(`${BASE}/api/sessions`, { headers: authHeaders(token) })).status).toBe(200);
    const out = await fetch(`${BASE}/api/auth/logout`, { method: "POST", headers: authHeaders(token), body: "{}" });
    expect(out.status).toBe(200);
    expect((await fetch(`${BASE}/api/sessions`, { headers: authHeaders(token) })).status).toBe(401);
    // A fresh sign-in still works.
    const again = (await (await login("10.0.0.52")).json()) as { token: string };
    expect((await fetch(`${BASE}/api/sessions`, { headers: authHeaders(again.token) })).status).toBe(200);
  });

  it("does not sign tokens with the password", async () => {
    // The old scheme was HMAC(sha256("rfc-token-secret:" + password)); a token
    // forged that way must not be accepted.
    const crypto = await import("node:crypto");
    const exp = String(Date.now() + 60_000);
    const key = crypto.createHash("sha256").update(`rfc-token-secret:${TEST_PASSWORD}`).digest();
    const forged = `${exp}.${crypto.createHmac("sha256", key).update(exp).digest("hex")}`;
    expect((await fetch(`${BASE}/api/sessions`, { headers: authHeaders(forged) })).status).toBe(401);
  });
});

describe("instructor-only routes", () => {
  it("reject requests with no Authorization header", async () => {
    const noAuth = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
    expect((await fetch(`${BASE}/api/session`, noAuth)).status).toBe(401);
    expect((await fetch(`${BASE}/api/sessions`)).status).toBe(401);
    expect((await fetch(`${BASE}/api/metrics`)).status).toBe(401);
    expect((await fetch(`${BASE}/api/questions`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })).status).toBe(401);
  });

  it("reject a malformed or bogus token", async () => {
    const res = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: authHeaders("garbage.notarealtoken"),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(401);
  });
});

describe("session lifecycle", () => {
  it("supports create → join → settings → start → quiz → end → delete", async () => {
    const loginRes = await login("10.0.0.4");
    const { token } = (await loginRes.json()) as { token: string };

    // Create.
    const createRes = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ difficulty: "all", questionCount: 5, timePerQuestion: 20 }),
    });
    expect(createRes.status).toBe(200);
    const { code } = (await createRes.json()) as { code: string };
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    // Initial state.
    const initial: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(initial).toMatchObject({ status: "waiting", players: [] });

    // Join requires a name.
    const emptyName = await fetch(`${BASE}/api/session/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "  " }),
    });
    expect(emptyName.status).toBe(400);

    // Join for real.
    const joinRes = await fetch(`${BASE}/api/session/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alice" }),
    });
    expect(joinRes.status).toBe(200);
    const { playerId, playerToken } = (await joinRes.json()) as { playerId: string; playerToken: string };

    // Settings can change while waiting.
    const settingsRes = await fetch(`${BASE}/api/session/${code}/settings`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ timePerQuestion: 45 }),
    });
    expect(settingsRes.status).toBe(200);
    const settingsBody: any = await settingsRes.json();
    expect(settingsBody.timePerQuestion).toBe(45);

    // Start.
    const startRes = await fetch(`${BASE}/api/session/${code}/start`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ durationMinutes: 5 }),
    });
    expect(startRes.status).toBe(200);
    const { endTime } = (await startRes.json()) as { endTime: number };
    expect(endTime).toBeGreaterThan(Date.now());

    // Settings lock once started.
    const lockedRes = await fetch(`${BASE}/api/session/${code}/settings`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ timePerQuestion: 10 }),
    });
    expect(lockedRes.status).toBe(409);

    // Wrong player token is rejected.
    const quizPost = (path: string, body: object) =>
      fetch(`${BASE}/api/session/${code}/quiz/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await quizPost("next", { playerId, playerToken: "nope" })).status).toBe(403);

    // The server serves the question, without its answer key.
    const nextRes = await quizPost("next", { playerId, playerToken });
    expect(nextRes.status).toBe(200);
    const served: any = await nextRes.json();
    expect(served.total).toBe(5);
    expect(served.question).not.toHaveProperty("correctAnswer");
    expect(served.question).not.toHaveProperty("explanation");

    // The server grades the answer and keeps the score.
    const key = CYBER_QUESTIONS.find((q) => q.id === served.question.id)!.correctAnswer;
    const answerRes = await quizPost("answer", { playerId, playerToken, answer: key });
    expect(answerRes.status).toBe(200);
    const graded: any = await answerRes.json();
    expect(graded.correct).toBe(true);
    expect(graded.score).toBeGreaterThanOrEqual(100);

    const afterScore: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(afterScore.players).toEqual([{ id: playerId, name: "Alice", score: graded.score, answered: 1 }]);

    // A client can no longer report its own score.
    const forged = await fetch(`${BASE}/api/session/${code}/score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId, playerToken, score: 100000, history: [] }),
    });
    expect(forged.status).toBe(404);
    const afterForge: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(afterForge.players[0].score).toBe(graded.score);

    // End.
    const endRes = await fetch(`${BASE}/api/session/${code}/end`, {
      method: "POST",
      headers: authHeaders(token),
      body: "{}",
    });
    expect(endRes.status).toBe(200);
    const afterEnd: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(afterEnd.status).toBe("finished");

    // Delete.
    const deleteRes = await fetch(`${BASE}/api/session/${code}`, {
      method: "DELETE",
      headers: authHeaders(token),
    });
    expect(deleteRes.status).toBe(200);
    const goneRes = await fetch(`${BASE}/api/session/${code}`);
    expect(goneRes.status).toBe(404);
  }, 15_000);

  it("preserves the untimed accommodation through create and settings", async () => {
    const { token } = (await (await login("10.0.0.5")).json()) as { token: string };

    // Created untimed.
    const { code } = (await (
      await fetch(`${BASE}/api/session`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ timePerQuestion: 0 }),
      })
    ).json()) as { code: string };

    let room: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(room.timePerQuestion).toBe(0);

    // Host switches to untimed on an existing timed session.
    const { code: code2 } = (await (
      await fetch(`${BASE}/api/session`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ timePerQuestion: 30 }),
      })
    ).json()) as { code: string };

    await fetch(`${BASE}/api/session/${code2}/settings`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ timePerQuestion: 0 }),
    });
    room = await (await fetch(`${BASE}/api/session/${code2}`)).json();
    expect(room.timePerQuestion).toBe(0);
  }, 15_000);

  it("runs a Close Call game over HTTP, with guesses and the answer hidden until the reveal", async () => {
    const { token } = (await (await login("10.0.0.41")).json()) as { token: string };
    const post = (path: string, body: unknown, auth = false) =>
      fetch(`${BASE}/api/session/${path}`, {
        method: "POST",
        headers: auth ? authHeaders(token) : { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const created = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ mode: "closecall", questionCount: 5, difficulty: "all", timePerQuestion: 20 }),
    });
    const { code } = (await created.json()) as { code: string };
    const p: any = await (await post(`${code}/join`, { name: "Sam" })).json();
    await post(`${code}/start`, { durationMinutes: 120 }, true);

    const g = await post(`${code}/closecall/guess`, { playerId: p.playerId, playerToken: p.playerToken, guess: "1,234,567" });
    expect(g.status).toBe(200);
    let room: any = await (await fetch(`${BASE}/api/session/${code}`)).json();
    expect(room.closecall).toMatchObject({ total: 5, phase: "guessing", lockedIn: [p.playerId], result: null });
    expect(JSON.stringify(room)).not.toContain("1234567");

    // Only the instructor can reveal or move on.
    expect((await post(`${code}/closecall/reveal`, {})).status).toBe(401);
    expect((await post(`${code}/closecall/next`, {}, true)).status).toBe(409);

    room = await (await post(`${code}/closecall/reveal`, {}, true)).json();
    expect(room.closecall.phase).toBe("revealed");
    expect(typeof room.closecall.result.answer).toBe("number");
    expect(room.closecall.result.entries[0]).toMatchObject({ playerId: p.playerId, guess: 1_234_567 });

    room = await (await post(`${code}/closecall/next`, {}, true)).json();
    expect(room.closecall.index).toBe(1);

    await fetch(`${BASE}/api/session/${code}`, { method: "DELETE", headers: authHeaders(token) });
  });

  it("lets a student leave before the start, with their own token only", async () => {
    const { token } = (await (await login("10.0.0.43")).json()) as { token: string };
    const created: any = await (
      await fetch(`${BASE}/api/session`, { method: "POST", headers: authHeaders(token), body: JSON.stringify({ questionCount: 5 }) })
    ).json();
    const join = async (name: string) =>
      (await (
        await fetch(`${BASE}/api/session/${created.code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        })
      ).json()) as any;
    const a = await join("Ana");
    const leave = (playerToken: string) =>
      fetch(`${BASE}/api/session/${created.code}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: a.playerId, playerToken }),
      });
    expect((await leave("not-the-token")).status).toBe(403);
    expect((await leave(a.playerToken)).status).toBe(200);
    const room: any = await (await fetch(`${BASE}/api/session/${created.code}`)).json();
    expect(room.players).toEqual([]);
    await fetch(`${BASE}/api/session/${created.code}`, { method: "DELETE", headers: authHeaders(token) });
  });

  it("hides a live question's answer from the solo check until its turn is over", async () => {
    const { token } = (await (await login("10.0.0.45")).json()) as { token: string };
    const post = (path: string, body: unknown, auth = false) =>
      fetch(`${BASE}${path}`, {
        method: "POST",
        headers: auth ? authHeaders(token) : { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const bank: any[] = ((await (await fetch(`${BASE}/api/questions`, { headers: authHeaders(token) })).json()) as any).questions;

    // Live quiz: the served question is locked.
    const quiz: any = await (await post("/api/session", { questionCount: 3, timePerQuestion: 20 }, true)).json();
    const p: any = await (await post(`/api/session/${quiz.code}/join`, { name: "Lee" })).json();
    await post(`/api/session/${quiz.code}/start`, { durationMinutes: 5 }, true);
    const served: any = await (await post(`/api/session/${quiz.code}/quiz/next`, { playerId: p.playerId, playerToken: p.playerToken })).json();
    const hostView: any = await (await fetch(`${BASE}/api/session/${quiz.code}`)).json();
    expect(hostView.quizTotal).toBe(3);
    expect(hostView.players[0].answered).toBe(0);
    const lookup = await post("/api/questions/check", { questionId: served.question.id, answer: "x" });
    expect(lookup.status).toBe(423);
    // A hint would narrow the answer for the class, so it is locked too.
    expect((await post("/api/questions/hint", { questionId: served.question.id })).status).toBe(423);

    // Game show: a points spin locks its question; the next turn unlocks it.
    const gs: any = await (await post("/api/session", { mode: "gameshow", teamCount: 2, rounds: 3 }, true)).json();
    await post(`/api/session/${gs.code}/join`, { name: "Ann" });
    await post(`/api/session/${gs.code}/start`, { durationMinutes: 120 }, true);
    let state: any = null;
    for (let i = 0; i < 12; i++) {
      state = await (await post(`/api/session/${gs.code}/spin`, {}, true)).json();
      if (state.gameshow.phase === "question") break;
      await post(`/api/session/${gs.code}/next-turn`, {}, true);
    }
    expect(state.gameshow.phase).toBe("question");
    const qid = state.gameshow.questionId;
    expect((await post("/api/questions/check", { questionId: qid, answer: "x" })).status).toBe(423);
    expect((await post("/api/questions/hint", { questionId: qid })).status).toBe(423);
    await post(`/api/session/${gs.code}/next-turn`, {}, true);
    // Unlocked again unless the same question is also on screen in the quiz above.
    if (qid !== served.question.id) {
      const after = await post("/api/questions/check", { questionId: qid, answer: bank.find((q) => q.id === qid).correctAnswer });
      expect(after.status).toBe(200);
    }

    for (const c of [quiz.code, gs.code]) await fetch(`${BASE}/api/session/${c}`, { method: "DELETE", headers: authHeaders(token) });
  }, 20_000);

  it("filters names, throttles joins per address, and lets the instructor remove a player", async () => {
    const { token } = (await (await login("10.0.0.61")).json()) as { token: string };
    const created: any = await (
      await fetch(`${BASE}/api/session`, { method: "POST", headers: authHeaders(token), body: JSON.stringify({ questionCount: 3 }) })
    ).json();
    const join = (name: string, ip = "10.9.9.9") =>
      fetch(`${BASE}/api/session/${created.code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
        body: JSON.stringify({ name }),
      });
    expect((await join("f.u.c.k", "10.9.9.1")).status).toBe(400);

    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await join(`Kid ${i}`)).status);
    expect(statuses.filter((x) => x === 200)).toHaveLength(60);
    expect(statuses[60]).toBe(429);

    const p: any = await (await join("Remove Me", "10.9.9.2")).json();
    const post = (path: string, body: unknown, auth = true) =>
      fetch(`${BASE}/api/session/${created.code}/${path}`, {
        method: "POST",
        headers: auth ? authHeaders(token) : { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await post("remove", { playerId: p.playerId }, false)).status).toBe(401);
    expect((await post("remove", { playerId: p.playerId })).status).toBe(200);
    expect((await post("leave", { playerId: p.playerId, playerToken: p.playerToken }, false)).status).toBe(403);
    await fetch(`${BASE}/api/session/${created.code}`, { method: "DELETE", headers: authHeaders(token) });
  }, 20_000);

  it("returns 404 for a nonexistent session code", async () => {
    const getRes = await fetch(`${BASE}/api/session/ZZZZZZ`);
    expect(getRes.status).toBe(404);

    const joinRes = await fetch(`${BASE}/api/session/ZZZZZZ/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Someone" }),
    });
    expect(joinRes.status).toBe(404);
  });

  it("narrows the reports to one session and names each student's session", async () => {
    const { token } = (await (await login("10.0.0.71")).json()) as { token: string };
    const create = async () =>
      ((await (
        await fetch(`${BASE}/api/session`, {
          method: "POST",
          headers: authHeaders(token),
          body: JSON.stringify({ questionCount: 3 }),
        })
      ).json()) as { code: string }).code;
    const join = (code: string, name: string, ip: string) =>
      fetch(`${BASE}/api/session/${code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
        body: JSON.stringify({ name }),
      });
    const first = await create();
    const second = await create();
    await join(first, "Ada", "10.0.0.72");
    await join(second, "Bo", "10.0.0.73");

    const one = (await (
      await fetch(`${BASE}/api/metrics?session=${first.toLowerCase()}`, { headers: authHeaders(token) })
    ).json()) as any;
    expect(one.totalStudents).toBe(1);
    expect(one.students[0]).toMatchObject({ name: "Ada", session: first });
    expect(typeof one.aiConfigured).toBe("boolean");

    const all = (await (await fetch(`${BASE}/api/metrics`, { headers: authHeaders(token) })).json()) as any;
    const sessionsSeen = all.students.map((s: any) => s.session);
    expect(sessionsSeen).toContain(first);
    expect(sessionsSeen).toContain(second);
    // Nothing a player keeps private (their token) reaches the report.
    expect(JSON.stringify(all)).not.toContain("playerToken");
    expect(Object.keys(all.students[0]).sort()).toEqual(
      ["accuracy", "attempted", "completionTime", "correct", "name", "score", "session", "uid", "wrongQuestions"],
    );

    expect((await fetch(`${BASE}/api/metrics?session=ZZZZZZ`, { headers: authHeaders(token) })).status).toBe(404);

    const { sessions } = (await (await fetch(`${BASE}/api/sessions`, { headers: authHeaders(token) })).json()) as any;
    expect(sessions.find((s: any) => s.code === first)).toMatchObject({ mode: "quiz", playerCount: 1 });

    for (const code of [first, second]) {
      await fetch(`${BASE}/api/session/${code}`, { method: "DELETE", headers: authHeaders(token) });
    }
  });
});
