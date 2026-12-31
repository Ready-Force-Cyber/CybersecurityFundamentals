/// <reference types="@cloudflare/workers-types" />

// A single Durable Object instance (named "global") that holds cross-room state:
// the editable question bank, the login rate-limit counters, and a registry of
// active room codes (so the dashboard and metrics can enumerate sessions).
import { CYBER_QUESTIONS } from "../server-data/question-bank";
import { mergeNewBuiltIns, reconcileBank } from "../lib/questions";
import { addQuestion, updateQuestion, removeQuestion, validateBank } from "../lib/bank-edits";
import type { Question } from "../constants";
import { type LiveLocks, addLock, removeLock, isLocked } from "../lib/live-lock";
import { createToken, verifyToken } from "./auth";
import { type RateTable, isOverLimit, recordHit } from "../lib/rate-limit";

interface SigningKey {
  /** SHA-256 of the instructor password the key was made for. */
  fingerprint: string;
  /** Random 256-bit secret, hex. Never leaves this object. */
  secret: string;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class GlobalDO {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const action = url.pathname.replace(/^\//, "");
    const body: any = request.method !== "GET" ? await request.json().catch(() => ({})) : {};
    const json = (data: unknown, status = 200) => Response.json(data, { status });
    const storage = this.state.storage;

    /** The bank as it stands: the stored copy, or the built-in set if none. */
    const loadBank = async (): Promise<Question[]> => {
      const stored = await storage.get<any[]>("questions");
      if (!stored) return CYBER_QUESTIONS;
      // A bank saved before a schema field existed would otherwise be served
      // forever, silently disabling anything that depends on that field.
      // Patch in the missing metadata and persist the repair once.
      const { questions: patched, repaired } = reconcileBank(stored, CYBER_QUESTIONS);
      // Questions added to the built-in bank since this copy was saved join
      // it once. Ones an instructor has removed are not brought back.
      const offered = await storage.get<string[]>("builtInOffered");
      const merged = mergeNewBuiltIns(patched, CYBER_QUESTIONS, offered);
      if (repaired || merged.added > 0) await storage.put("questions", merged.questions);
      if (!offered || offered.length !== merged.offered.length) {
        await storage.put("builtInOffered", merged.offered);
      }
      return merged.questions;
    };

    /**
     * A bank saved by an instructor from this release on has seen every
     * built-in question there is, so none is added to it behind their back.
     */
    const markBuiltInsOffered = () => storage.put("builtInOffered", CYBER_QUESTIONS.map((q) => q.id));

    /**
     * The token-signing secret: random, kept only here. A new password (a new
     * fingerprint) gets a new secret, which signs every instructor out.
     */
    const signingSecret = async (fingerprint: string): Promise<string> => {
      const stored = await storage.get<SigningKey>("signingKey");
      if (stored && stored.fingerprint === fingerprint) return stored.secret;
      const fresh: SigningKey = { fingerprint, secret: randomHex(32) };
      await storage.put("signingKey", fresh);
      await storage.delete("revokedTokens");
      return fresh.secret;
    };

    switch (action) {
      // ---- Instructor tokens ------------------------------------------
      case "auth:issue": {
        return json({ token: await createToken(await signingSecret(String(body.fingerprint))) });
      }
      case "auth:verify": {
        const token = String(body.token ?? "");
        const ok = await verifyToken(await signingSecret(String(body.fingerprint)), token);
        if (!ok) return json({ ok: false });
        const revoked = (await storage.get<Record<string, number>>("revokedTokens")) ?? {};
        return json({ ok: !revoked[token.split(".")[1]] });
      }
      case "auth:revoke": {
        const token = String(body.token ?? "");
        if (!(await verifyToken(await signingSecret(String(body.fingerprint)), token))) return json({ ok: true });
        const now = Date.now();
        const revoked = (await storage.get<Record<string, number>>("revokedTokens")) ?? {};
        for (const [sig, exp] of Object.entries(revoked)) if (exp <= now) delete revoked[sig];
        const [exp, sig] = token.split(".");
        revoked[sig] = Number(exp);
        await storage.put("revokedTokens", revoked);
        return json({ ok: true });
      }

      case "questions:get": {
        return json({ questions: await loadBank() });
      }

      case "questions:set": {
        const checked = validateBank(body.questions);
        if (!checked.ok) return json({ error: checked.error }, checked.status);
        await storage.put("questions", checked.value);
        await markBuiltInsOffered();
        return json({ questions: checked.value });
      }

      // One question at a time. A Durable Object handles one request at a
      // time, so read-change-write here can't lose another instructor's edit.
      case "questions:add":
      case "questions:update":
      case "questions:delete": {
        const bank = await loadBank();
        const result =
          action === "questions:add"
            ? addQuestion(bank, body.question)
            : action === "questions:update"
              ? updateQuestion(bank, String(body.id ?? ""), body.question)
              : removeQuestion(bank, String(body.id ?? ""));
        if (!result.ok) return json({ error: result.error }, result.status);
        await storage.put("questions", result.value.bank);
        await markBuiltInsOffered();
        return json(
          { question: result.value.question, questions: result.value.bank },
          action === "questions:add" ? 201 : 200,
        );
      }

      // Restore the built-in bank. Dropping the stored copy is enough:
      // questions:get serves the built-in set whenever nothing is stored.
      case "questions:reset": {
        await storage.delete("questions");
        return json({ questions: CYBER_QUESTIONS });
      }

      // Count a request against a limit. With `peek`, only say whether the
      // limit is already used up (nothing is counted or stored).
      case "rate": {
        const key = String(body.key ?? "");
        const limit = Number(body.limit) || 1;
        const windowMs = Number(body.windowMs) || 60_000;
        const now = Date.now();
        const table = (await storage.get<RateTable>("rate")) ?? {};
        if (body.peek) return json({ limited: isOverLimit(table, key, limit, now) });
        // Expired entries are pruned and the table is capped in size, so it
        // can always be saved, even under a flood from very many addresses.
        const result = recordHit(table, key, limit, windowMs, now);
        await storage.put("rate", result.table);
        return json({ limited: result.limited });
      }

      // Questions on screen in a live game, hidden from the solo answer check.
      case "live:lock": {
        const locks = (await storage.get<LiveLocks>("liveLocks")) ?? {};
        await storage.put("liveLocks", addLock(locks, String(body.id), Number(body.until) || 0, Date.now()));
        return json({ ok: true });
      }
      case "live:unlock": {
        const locks = (await storage.get<LiveLocks>("liveLocks")) ?? {};
        await storage.put("liveLocks", removeLock(locks, String(body.id)));
        return json({ ok: true });
      }
      case "live:check": {
        const locks = (await storage.get<LiveLocks>("liveLocks")) ?? {};
        return json({ locked: isLocked(locks, String(body.id), Date.now()) });
      }

      case "rooms:add": {
        const rooms = (await storage.get<Record<string, number>>("rooms")) ?? {};
        rooms[body.code] = Date.now();
        await storage.put("rooms", rooms);
        return json({ ok: true });
      }

      case "rooms:remove": {
        const rooms = (await storage.get<Record<string, number>>("rooms")) ?? {};
        delete rooms[body.code];
        await storage.put("rooms", rooms);
        return json({ ok: true });
      }

      case "rooms:list": {
        const rooms = (await storage.get<Record<string, number>>("rooms")) ?? {};
        return json({
          rooms: Object.entries(rooms).map(([code, createdAt]) => ({ code, createdAt })),
        });
      }

      default:
        return json({ error: "Unknown action." }, 404);
    }
  }
}
