import { describe, it, expect } from "vitest";
import { findPlayer, hasOwnPlayer, tokensMatch } from "../src/lib/player-auth";

const players = {
  "p-1": { id: "p-1", token: "a".repeat(32), name: "Alice" },
  "p-2": { id: "p-2", token: "b".repeat(32), name: "Bo" },
};

describe("findPlayer", () => {
  it("returns the player whose id and token both match", () => {
    expect(findPlayer(players, "p-1", "a".repeat(32))).toBe(players["p-1"]);
  });

  it("refuses a wrong, missing or another player's token", () => {
    expect(findPlayer(players, "p-1", "b".repeat(32))).toBeNull();
    expect(findPlayer(players, "p-1", undefined)).toBeNull();
    expect(findPlayer(players, "p-1", "")).toBeNull();
    expect(findPlayer(players, "p-1", "a".repeat(31))).toBeNull();
    expect(findPlayer(players, "p-1", "a".repeat(33))).toBeNull();
  });

  // The bug this guards: a plain object also answers to these names, and none
  // of them has a token, so "no token" used to match "no token".
  it("never treats a built-in property of the players object as a player", () => {
    for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "__defineGetter__"]) {
      expect(findPlayer(players, id, undefined)).toBeNull();
      expect(findPlayer(players, id, "")).toBeNull();
      expect(findPlayer(players, id, "a".repeat(32))).toBeNull();
      expect(hasOwnPlayer(players, id)).toBe(false);
    }
  });

  it("refuses ids and tokens that are not text", () => {
    for (const id of [undefined, null, 1, true, {}, [], ["p-1"], { toString: () => "p-1" }]) {
      expect(findPlayer(players, id, "a".repeat(32))).toBeNull();
    }
    for (const token of [null, 1, true, {}, ["a".repeat(32)], { length: 32 }]) {
      expect(findPlayer(players, "p-1", token)).toBeNull();
    }
  });

  it("refuses a stored record that is not a player", () => {
    const odd = { x: null, y: "text" } as unknown as Record<string, { token: string }>;
    expect(findPlayer(odd, "x", undefined)).toBeNull();
    expect(findPlayer(odd, "y", undefined)).toBeNull();
  });
});

describe("tokensMatch", () => {
  it("matches only identical, non-empty text", () => {
    expect(tokensMatch("abc", "abc")).toBe(true);
    expect(tokensMatch("abc", "abd")).toBe(false);
    expect(tokensMatch("abc", "ab")).toBe(false);
    expect(tokensMatch("ab", "abc")).toBe(false);
    expect(tokensMatch("abab", "ab")).toBe(false);
    expect(tokensMatch("", "")).toBe(false);
    expect(tokensMatch(undefined, undefined)).toBe(false);
  });
});
