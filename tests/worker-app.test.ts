import { describe, it, expect } from "vitest";
import app, { type Env } from "../src/worker/index";
import { RoomDO } from "../src/worker/room-do";
import { GlobalDO } from "../src/worker/global-do";
import { createToken } from "../src/worker/auth";
import { CYBER_QUESTIONS } from "../src/server-data/question-bank";

// Route-level tests for the Cloudflare Worker — the code the live site runs.
// The Worker's routes are exercised for real; only the platform is faked: each
// Durable Object namespace hands out the real DO class over in-memory storage.

function fakeState() {
  const map = new Map<string, any>();
  return {
    storage: {
      get: async (key: string) => map.get(key),
      put: async (key: string, value: any) => void map.set(key, value),
      delete: async (key: string) => map.delete(key),
      deleteAll: async () => map.clear(),
    },
  } as any;
}

function fakeNamespace<T extends { fetch(r: Request): Promise<Response> }>(make: () => T) {
  const objects = new Map<string, T>();
  return {
    idFromName: (name: string) => name,
    get: (id: string) => {
      if (!objects.has(id)) objects.set(id, make());
      const object = objects.get(id)!;
      return { fetch: (url: string, init?: RequestInit) => object.fetch(new Request(url, init)) };
    },
  } as any;
}

const PASSWORD = "worker-test-password";

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as any,
    ROOMS: fakeNamespace(() => new RoomDO(fakeState())),
    GLOBAL: fakeNamespace(() => new GlobalDO(fakeState())),
    APP_PASSWORD: PASSWORD,
    ...overrides,
  };
}

function call(env: Env, path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  return app.fetch(
    new Request(`https://example.test${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    env,
  );
}

async function signIn(env: Env, password = PASSWORD) {
  return call(env, "/api/auth/login", { body: { password } });
}

describe("Worker: keeping a class session safe", () => {
  async function newSession() {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    const { code } = (await (await call(env, "/api/session", { body: { questionCount: 3 }, token })).json()) as any;
    return { env, token, code };
  }
  const join = (env: Env, code: string, name: string) => call(env, `/api/session/${code}/join`, { body: { name } });

  it("refuses an offensive name", async () => {
    const { env, code } = await newSession();
    const res = await join(env, code, "sh1t head");
    expect(res.status).toBe(400);
    expect((await join(env, code, "Harshit")).status).toBe(200);
  });

  it("limits how fast one network can join", async () => {
    const { env, code } = await newSession();
    const statuses: number[] = [];
    for (let i = 0; i < 62; i++) statuses.push((await join(env, code, `Student ${i}`)).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(60);
    expect(statuses.slice(-1)[0]).toBe(429);
  });

  it("lets only the instructor remove a player, whose token then stops working", async () => {
    const { env, token, code } = await newSession();
    const p: any = await (await join(env, code, "Pat")).json();
    expect((await call(env, `/api/session/${code}/remove`, { body: { playerId: p.playerId } })).status).toBe(401);
    const res = await call(env, `/api/session/${code}/remove`, { body: { playerId: p.playerId }, token });
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).players).toEqual([]);
    const leave = await call(env, `/api/session/${code}/leave`, { body: { playerId: p.playerId, playerToken: p.playerToken } });
    expect(leave.status).toBe(403);
  });
});

describe("Worker: AI suggestions", () => {
  it("sends Gemini class totals only — no student names — and is rate-limited", async () => {
    const env = makeEnv({ GEMINI_API_KEY: "test-key" });
    const { token } = (await (await signIn(env)).json()) as any;
    const { code } = (await (await call(env, "/api/session", { body: { questionCount: 1 }, token })).json()) as any;
    const me: any = await (await call(env, `/api/session/${code}/join`, { body: { name: "Zelda Quill" } })).json();
    await call(env, `/api/session/${code}/start`, { body: { durationMinutes: 5 }, token });
    const auth = { playerId: me.playerId, playerToken: me.playerToken };
    await call(env, `/api/session/${code}/quiz/next`, { body: auth });
    await call(env, `/api/session/${code}/quiz/answer`, { body: { ...auth, answer: "x" } });

    const sent: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: any, init?: any) => {
      sent.push(String(init?.body ?? ""));
      const text = JSON.stringify({ suggestions: [{ title: "t", description: "d" }] });
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    }) as any;
    try {
      // The browser may send anything; the server must ignore it.
      const res = await call(env, "/api/metrics/analyze", { body: { metrics: { students: [{ name: "Zelda Quill" }] } }, token });
      expect(res.status).toBe(200);
      expect(sent).toHaveLength(1);
      expect(sent[0]).not.toContain("Zelda");
      expect(sent[0]).toContain("totalStudents");

      const statuses: number[] = [];
      for (let i = 0; i < 10; i++) statuses.push((await call(env, "/api/metrics/analyze", { body: {}, token })).status);
      expect(statuses).toContain(429);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("Worker: instructor tokens", () => {
  const sessions = (env: Env, token: string) => call(env, "/api/sessions", { token });

  it("revokes a token on sign-out", async () => {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    expect((await sessions(env, token)).status).toBe(200);
    expect((await call(env, "/api/auth/logout", { body: {}, token })).status).toBe(200);
    expect((await sessions(env, token)).status).toBe(401);
  });

  it("does not accept a token signed with the password itself", async () => {
    const env = makeEnv();
    const forged = await createToken(PASSWORD);
    expect((await sessions(env, forged)).status).toBe(401);
  });

  it("signs everyone out when the password changes", async () => {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    env.APP_PASSWORD = "a-brand-new-password";
    expect((await sessions(env, token)).status).toBe(401);
    const fresh = (await (await signIn(env, "a-brand-new-password")).json()) as any;
    expect((await sessions(env, fresh.token)).status).toBe(200);
  });
});

describe("Worker: instructor sign-in", () => {
  it("signs in with the configured password", async () => {
    const res = await signIn(makeEnv());
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).token).toBeTruthy();
  });

  it("rejects a wrong password", async () => {
    expect((await signIn(makeEnv(), "wrong")).status).toBe(401);
  });

  // The repository is public. A built-in fallback password is a password
  // everyone knows, so with no secret configured sign-in must be refused.
  describe("with no APP_PASSWORD configured", () => {
    const env = () => makeEnv({ APP_PASSWORD: undefined });

    it("refuses sign-in outright", async () => {
      const res = await signIn(env(), "anything");
      expect(res.status).toBe(503);
    });

    it("does not accept the old default password", async () => {
      expect((await signIn(env(), "readyforce")).status).toBe(503);
    });

    it("does not accept a token forged from the old default password", async () => {
      const forged = await createToken("readyforce");
      expect((await call(env(), "/api/sessions", { token: forged })).status).toBe(401);
      expect((await call(env(), "/api/session", { body: {}, token: forged })).status).toBe(401);
    });

    it("treats an empty secret the same as a missing one", async () => {
      expect((await signIn(makeEnv({ APP_PASSWORD: "" }), "")).status).toBe(503);
    });

    it("still serves students", async () => {
      expect((await call(env(), "/api/questions")).status).toBe(200);
    });
  });
});

describe("Worker: answer key exposure", () => {
  it("serves students the bank without answers or explanations", async () => {
    const res = await call(makeEnv(), "/api/questions");
    const { questions } = (await res.json()) as { questions: any[] };
    expect(questions).toHaveLength(CYBER_QUESTIONS.length);
    const raw = JSON.stringify(questions);
    expect(raw).not.toContain("correctAnswer");
    for (const q of CYBER_QUESTIONS) expect(raw).not.toContain(q.explanation);
  });

  it("treats an invalid token as a student, not an instructor", async () => {
    const res = await call(makeEnv(), "/api/questions", { token: "123.abc" });
    expect(JSON.stringify(await res.json())).not.toContain("correctAnswer");
  });

  it("serves a signed-in instructor the full bank, to edit", async () => {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    const { questions } = (await (await call(env, "/api/questions", { token })).json()) as any;
    expect(questions[0]).toHaveProperty("correctAnswer");
  });

  it("grades a solo-practice answer on the server", async () => {
    const env = makeEnv();
    const q = CYBER_QUESTIONS[0];
    const right: any = await (
      await call(env, "/api/questions/check", { body: { questionId: q.id, answer: q.correctAnswer } })
    ).json();
    expect(right).toEqual({ correct: true, correctAnswer: q.correctAnswer, explanation: q.explanation });

    const wrong: any = await (
      await call(env, "/api/questions/check", { body: { questionId: q.id, answer: "nope" } })
    ).json();
    expect(wrong.correct).toBe(false);

    const missing = await call(env, "/api/questions/check", { body: { questionId: "nope", answer: "x" } });
    expect(missing.status).toBe(404);
  });

  it("gives a solo-practice hint: one wrong option, never the answer", async () => {
    const env = makeEnv();
    const q = CYBER_QUESTIONS[0];
    const hint: any = await (await call(env, "/api/questions/hint", { body: { questionId: q.id } })).json();
    expect(q.options).toContain(hint.remove);
    expect(hint.remove).not.toBe(q.correctAnswer);
    expect(Object.keys(hint)).toEqual(["remove"]);

    const again: any = await (await call(env, "/api/questions/hint", { body: { questionId: q.id } })).json();
    expect(again.remove).toBe(hint.remove);

    expect((await call(env, "/api/questions/hint", { body: { questionId: "nope" } })).status).toBe(404);
  });

  it("adds, edits and removes one question at a time, for instructors only", async () => {
    const env = makeEnv();
    const newQuestion = {
  concept: "integrity",
  difficulty: "easy",
  question: "A file's checksum changed after download. What does that suggest?",
  options: ["The file was altered", "The file is faster", "The file is encrypted", "Nothing at all"],
  correctAnswer: "The file was altered",
  explanation: "A different checksum means the contents are not what was published.",
};

    expect((await call(env, "/api/questions", { body: { question: newQuestion } })).status).toBe(401);
    const { token } = (await (await signIn(env)).json()) as any;

    // Add
    const added = await call(env, "/api/questions", { body: { question: newQuestion }, token });
    expect(added.status).toBe(201);
    const { question, questions } = (await added.json()) as any;
    expect(question.id).toBeTruthy();
    expect(questions).toHaveLength(CYBER_QUESTIONS.length + 1);

    // Students see it (without the answer), and it grades on the server.
    const publicBank: any = await (await call(env, "/api/questions")).json();
    const seen = publicBank.questions.find((q: any) => q.id === question.id);
    expect(seen.question).toBe(newQuestion.question);
    expect(seen).not.toHaveProperty("correctAnswer");
    const graded: any = await (
      await call(env, "/api/questions/check", { body: { questionId: question.id, answer: "The file was altered" } })
    ).json();
    expect(graded.correct).toBe(true);

    // Edit
    const edited = await call(env, `/api/questions/${question.id}`, {
      method: "PUT",
      body: { question: { ...newQuestion, difficulty: "hard" } },
      token,
    });
    expect(edited.status).toBe(200);
    expect(((await edited.json()) as any).question).toMatchObject({ id: question.id, difficulty: "hard" });

    // An invalid edit is refused and changes nothing.
    const bad = await call(env, `/api/questions/${question.id}`, {
      method: "PUT",
      body: { question: { ...newQuestion, correctAnswer: "" } },
      token,
    });
    expect(bad.status).toBe(400);

    // Remove
    const removed = await call(env, `/api/questions/${question.id}`, { method: "DELETE", token });
    expect(removed.status).toBe(200);
    expect(((await removed.json()) as any).questions).toHaveLength(CYBER_QUESTIONS.length);
    const again = await call(env, `/api/questions/${question.id}`, { method: "DELETE", token });
    expect(again.status).toBe(404);
  });

  it("refuses to save the student copy of the bank over the answer key", async () => {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    const student: any = await (await call(env, "/api/questions")).json();
    const res = await call(env, "/api/questions", { method: "PUT", body: { questions: student.questions }, token });
    expect(res.status).toBe(400);
    const full: any = await (await call(env, "/api/questions", { token })).json();
    expect(full.questions[0].correctAnswer).toBeTruthy();
  });

  it("lets only an instructor reset the bank, and restores the built-in set", async () => {
    const env = makeEnv();
    expect((await call(env, "/api/questions/reset", { body: {} })).status).toBe(401);

    const { token } = (await (await signIn(env)).json()) as any;
    await call(env, "/api/questions", { method: "PUT", body: { questions: [] }, token });
    expect(((await (await call(env, "/api/questions", { token })).json()) as any).questions).toHaveLength(0);

    const reset = await call(env, "/api/questions/reset", { body: {}, token });
    expect(reset.status).toBe(200);
    expect(((await (await call(env, "/api/questions")).json()) as any).questions).toHaveLength(
      CYBER_QUESTIONS.length,
    );
  });
});

describe("Worker: live quiz", () => {
  async function startedQuiz() {
    const env = makeEnv();
    const { token } = (await (await signIn(env)).json()) as any;
    const { code } = (await (
      await call(env, "/api/session", { body: { questionCount: 3, timePerQuestion: 0 }, token })
    ).json()) as any;
    const me: any = await (await call(env, `/api/session/${code}/join`, { body: { name: "Alice" } })).json();
    await call(env, `/api/session/${code}/start`, { body: { durationMinutes: 10 }, token });
    const auth = { playerId: me.playerId, playerToken: me.playerToken };
    return { env, code, auth, token };
  }

  it("serves, grades and scores a quiz without ever sending the key first", async () => {
    const { env, code, auth } = await startedQuiz();

    for (let i = 0; i < 3; i++) {
      const served: any = await (await call(env, `/api/session/${code}/quiz/next`, { body: auth })).json();
      expect(served.done).toBe(false);
      expect(JSON.stringify(served)).not.toContain("correctAnswer");

      const key = CYBER_QUESTIONS.find((q) => q.id === served.question.id)!.correctAnswer;
      const graded: any = await (
        await call(env, `/api/session/${code}/quiz/answer`, { body: { ...auth, answer: key } })
      ).json();
      expect(graded.correct).toBe(true);
      expect(graded.score).toBe((i + 1) * 100);
    }

    const done: any = await (await call(env, `/api/session/${code}/quiz/next`, { body: auth })).json();
    expect(done.done).toBe(true);

    const state: any = await (await call(env, `/api/session/${code}`)).json();
    expect(state.players[0]).toMatchObject({ name: "Alice", score: 300 });
    expect(JSON.stringify(state)).not.toContain("correctAnswer");
  });

  it("hides a live question's answer from the solo check while it's on screen", async () => {
    const { env, code, auth } = await startedQuiz();
    const res = await call(env, `/api/session/${code}/quiz/next`, { body: auth });
    const served: any = await res.json();
    expect(served).not.toHaveProperty("liveLock"); // internal instruction is stripped
    const wrong = served.question.options.find(
      (o: string) => o !== CYBER_QUESTIONS.find((q) => q.id === served.question.id)!.correctAnswer,
    );
    const lookup = await call(env, "/api/questions/check", { body: { questionId: served.question.id, answer: wrong } });
    expect(lookup.status).toBe(423);
    expect(JSON.stringify(await lookup.json())).not.toContain("correctAnswer");

    // Another question, not on screen, still grades normally for solo practice.
    const other = CYBER_QUESTIONS.find((q) => q.id !== served.question.id)!;
    const solo = await call(env, "/api/questions/check", { body: { questionId: other.id, answer: other.correctAnswer } });
    expect(solo.status).toBe(200);
  });

  it("sends security headers on API responses, and 404s unknown API paths as JSON", async () => {
    const env = makeEnv();
    const res = await call(env, "/api/questions");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const missing = await call(env, "/api/no-such-route");
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as any).error).toBeTruthy();
  });

  it("gives a client no way to report its own score", async () => {
    const { env, code, auth } = await startedQuiz();
    const res = await call(env, `/api/session/${code}/score`, { body: { ...auth, score: 100000, history: [] } });
    expect(res.status).toBe(404);
    const state: any = await (await call(env, `/api/session/${code}`)).json();
    expect(state.players[0].score).toBe(0);
  });

  it("rejects quiz calls with a wrong player token", async () => {
    const { env, code, auth } = await startedQuiz();
    const res = await call(env, `/api/session/${code}/quiz/next`, { body: { ...auth, playerToken: "nope" } });
    expect(res.status).toBe(403);
  });

  it("feeds the instructor reports from the server's own record", async () => {
    const { env, code, auth, token } = await startedQuiz();
    const served: any = await (await call(env, `/api/session/${code}/quiz/next`, { body: auth })).json();
    await call(env, `/api/session/${code}/quiz/answer`, { body: { ...auth, answer: "wrong on purpose" } });

    const metrics: any = await (await call(env, "/api/metrics", { token })).json();
    const stat = metrics.questionStats.find((s: any) => s.id === served.question.id);
    expect(stat).toMatchObject({ attempted: 1, correct: 0 });
  });
});
