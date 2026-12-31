import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";

// Checks from the security review, against the real Node server. It gets its
// own server because the last test deliberately pauses sign-in for everyone.

const require = createRequire(import.meta.url);
const TSX_CLI = path.join(path.dirname(require.resolve("tsx/package.json")), "dist", "cli.mjs");
const REPO_ROOT = path.resolve(__dirname, "..");
const PORT = 3797;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = "security-test-pw";

let child: ChildProcess;
let output = "";

beforeAll(async () => {
  child = spawn(process.execPath, [TSX_CLI, "server.ts"], {
    cwd: REPO_ROOT,
    // HOST and NODE_ENV are cleared so the development default is what runs.
    env: { ...process.env, PORT: String(PORT), APP_PASSWORD: PASSWORD, DISABLE_HMR: "true", TRUST_PROXY: "1", HOST: "", NODE_ENV: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => (output += String(d)));
  const start = Date.now();
  while (Date.now() - start < 20_000) {
    try {
      if ((await fetch(`${BASE}/api/questions`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Server did not become ready");
}, 30_000);

afterAll(() => {
  child?.kill();
});

const post = (pathname: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${BASE}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const login = (ip: string, password = PASSWORD) => post("/api/auth/login", { password }, { "X-Forwarded-For": ip });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const sessions = (token: string) => fetch(`${BASE}/api/sessions`, { headers: bearer(token) });

describe("Node server: signing out", () => {
  it("cannot be undone by respelling the token", async () => {
    const { token } = (await (await login("10.1.0.1")).json()) as { token: string };
    const [exp, sig] = token.split(".");
    const respelled = [`${exp}.${sig.toUpperCase()}`, `${token}.zz`, `${token}zz`, `0${token}`];

    expect((await sessions(token)).status).toBe(200);
    for (const t of respelled) expect((await sessions(t)).status).toBe(401);

    expect((await post("/api/auth/logout", {}, bearer(token))).status).toBe(200);
    for (const t of [token, ...respelled]) {
      expect((await sessions(t)).status).toBe(401);
      const bank = await fetch(`${BASE}/api/questions`, { headers: bearer(t) });
      expect(JSON.stringify(await bank.json())).not.toContain("correctAnswer");
    }
  });
});

describe("Node server: player checks", () => {
  it("refuses built-in property names and tokens that are not text", async () => {
    const { token } = (await (await login("10.1.0.2")).json()) as { token: string };
    const { code } = (await (await post("/api/session", { questionCount: 3, timePerQuestion: 0 }, bearer(token))).json()) as any;
    const me = (await (await post(`/api/session/${code}/join`, { name: "Alice" })).json()) as any;
    await post(`/api/session/${code}/start`, { durationMinutes: 5 }, bearer(token));

    for (const playerId of ["__proto__", "constructor", "toString", undefined]) {
      for (const route of ["quiz/next", "quiz/answer", "quiz/review", "leave"]) {
        expect((await post(`/api/session/${code}/${route}`, { playerId, answer: "x" })).status).toBe(403);
      }
    }
    for (const playerToken of [undefined, null, "", 0, true, [me.playerToken], { length: 32 }]) {
      expect((await post(`/api/session/${code}/quiz/next`, { playerId: me.playerId, playerToken })).status).toBe(403);
    }
    const ok = await post(`/api/session/${code}/quiz/next`, { playerId: me.playerId, playerToken: me.playerToken });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as any).index).toBe(0);
  });
});

describe("Node server: API replies are not stored", () => {
  it("marks API replies no-store, errors included", async () => {
    const { token } = (await (await login("10.1.0.3")).json()) as { token: string };
    const replies = [
      await fetch(`${BASE}/api/questions`),
      await fetch(`${BASE}/api/questions`, { headers: bearer(token) }),
      await sessions(token),
      await sessions("nope"),
      await fetch(`${BASE}/api/metrics`, { headers: bearer(token) }),
      await fetch(`${BASE}/api/session/NOPE22`),
    ];
    for (const res of replies) expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("Node server: development default", () => {
  it("answers on this computer only", async () => {
    expect(output).toContain("this computer only");
    const lan = Object.values(os.networkInterfaces())
      .flat()
      .find((a) => a && a.family === "IPv4" && !a.internal)?.address;
    if (!lan) return; // No network connection to test from.
    const reachable = await new Promise<boolean>((resolve) => {
      const socket = net.connect({ host: lan, port: PORT, timeout: 1500 });
      socket.once("connect", () => (socket.destroy(), resolve(true)));
      socket.once("error", () => resolve(false));
      socket.once("timeout", () => (socket.destroy(), resolve(false)));
    });
    expect(reachable).toBe(false);
  });
});

describe("Node server: sign-in guessing", () => {
  it("counts a whole IPv6 /64 as one caller", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await login(`2001:db8:1:2::${(i + 1).toString(16)}`, "guess")).status);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses.slice(5)).toEqual([429, 429]);
    expect((await login("2001:db8:1:3::1")).status).toBe(200);
  });

  // Keep this last: it pauses sign-in on this server.
  it("pauses sign-in for everyone after too many wrong passwords from many addresses", async () => {
    const { token } = (await (await login("10.1.0.4")).json()) as { token: string };
    const statuses: number[] = [];
    for (let i = 0; i < 52; i++) statuses.push((await login(`198.51.100.${i + 1}`, `guess-${i}`)).status);
    // Five wrong guesses were already made by the test above.
    expect(statuses.filter((s) => s === 401)).toHaveLength(45);
    expect(statuses.slice(45).every((s) => s === 429)).toBe(true);

    const blocked = await login("203.0.113.200");
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as any).error).toMatch(/paused/i);
    // An instructor who is already signed in carries on.
    expect((await sessions(token)).status).toBe(200);
  });
});
