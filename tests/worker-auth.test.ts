import { describe, it, expect, vi, afterEach } from "vitest";
import { createToken, verifyToken, passwordMatches } from "../src/worker/auth";

describe("createToken / verifyToken", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a token verified with the same secret it was created with", async () => {
    const token = await createToken("secret");
    expect(await verifyToken("secret", token)).toBe(true);
  });

  it("rejects a token verified with a different secret", async () => {
    const token = await createToken("secret-a");
    expect(await verifyToken("secret-b", token)).toBe(false);
  });

  it("rejects a tampered signature", async () => {
    const token = await createToken("secret");
    const [exp, sig] = token.split(".");
    const flipped = sig.slice(0, -1) + (sig.at(-1) === "0" ? "1" : "0");
    expect(await verifyToken("secret", `${exp}.${flipped}`)).toBe(false);
  });

  it("rejects malformed tokens", async () => {
    expect(await verifyToken("secret", "")).toBe(false);
    expect(await verifyToken("secret", "no-dot-here")).toBe(false);
    expect(await verifyToken("secret", "123456.")).toBe(false);
    expect(await verifyToken("secret", ".abcdef")).toBe(false);
  });

  it("rejects an expired token", async () => {
    vi.useFakeTimers();
    const start = new Date(2030, 0, 1);
    vi.setSystemTime(start);

    const token = await createToken("secret");
    // Advance well past the 12-hour TTL.
    vi.setSystemTime(new Date(start.getTime() + 13 * 60 * 60 * 1000));

    expect(await verifyToken("secret", token)).toBe(false);
  });

  it("accepts a token that has not yet expired", async () => {
    vi.useFakeTimers();
    const start = new Date(2030, 0, 1);
    vi.setSystemTime(start);

    const token = await createToken("secret");
    // Advance, but stay within the 12-hour TTL.
    vi.setSystemTime(new Date(start.getTime() + 1 * 60 * 60 * 1000));

    expect(await verifyToken("secret", token)).toBe(true);
  });
});

describe("passwordMatches", () => {
  it("returns true for identical passwords", async () => {
    expect(await passwordMatches("hunter2", "hunter2")).toBe(true);
  });

  it("returns false for different passwords of the same length", async () => {
    expect(await passwordMatches("hunter2", "hunter3")).toBe(false);
  });

  it("returns false for passwords of different lengths", async () => {
    expect(await passwordMatches("short", "a-much-longer-password")).toBe(false);
  });

  it("returns false against an empty expected password", async () => {
    expect(await passwordMatches("anything", "")).toBe(false);
  });
});

// Sign-out is recorded against the signature exactly as it was issued, so a
// token must have exactly one accepted spelling.
describe("verifyToken: one spelling only", () => {
  it("rejects the same token with its signature in capitals", async () => {
    const token = await createToken("secret");
    const [exp, sig] = token.split(".");
    expect(await verifyToken("secret", `${exp}.${sig.toUpperCase()}`)).toBe(false);
    const mixed = sig.replace(/[a-f]/, (c) => c.toUpperCase());
    if (mixed !== sig) expect(await verifyToken("secret", `${exp}.${mixed}`)).toBe(false);
  });

  it("rejects extra text before, inside or after the token", async () => {
    const token = await createToken("secret");
    const [exp, sig] = token.split(".");
    for (const odd of [
      `${token}.zz`,
      `${token}.`,
      `${token}zz`,
      `${token} `,
      ` ${token}`,
      `${token}\n`,
      `0${exp}.${sig}`,
      `+${exp}.${sig}`,
      `${exp}.0${sig}`,
      `${exp}.${sig.slice(0, 62)}`,
      `${exp}.0x${sig.slice(2)}`,
      `${Number(exp).toExponential()}.${sig}`,
    ]) {
      expect(await verifyToken("secret", odd)).toBe(false);
    }
    expect(await verifyToken("secret", token)).toBe(true);
  });

  it("rejects values that are not text", async () => {
    for (const odd of [undefined, null, 5, {}, ["1.a"]]) {
      expect(await verifyToken("secret", odd as unknown as string)).toBe(false);
    }
  });
});
