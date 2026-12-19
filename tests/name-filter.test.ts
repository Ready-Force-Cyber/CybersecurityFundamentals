import { describe, it, expect } from "vitest";
import { isAllowedName } from "../src/lib/name-filter";

describe("isAllowedName", () => {
  it("allows ordinary names and nicknames", () => {
    for (const n of [
      "Alex", "Maya", "Jordan", "Red Fox", "Anne-Marie", "O'Neil", "Cassidy", "Dickens", "Hancock",
      "Scunthorpe", "Sussex", "Matt", "Titus", "Kassandra", "Grape", "Shiitake", "Glass", "Cumberland",
      "Peacock", "Basil", "José", "Zoë", "Kai 2", "CyberNinja", "Harshit", "Hoeun", "Nazir", "Spicer",
      "Kike", "Therapist", "Vivian", "Avery", "Grayson",
    ]) {
      expect(isAllowedName(n), n).toBe(true);
    }
  });

  it("blocks profanity, including disguised spellings", () => {
    for (const n of ["fuck", "Fvck you", "sh1t", "F U C K", "f.u.c.k", "fuuuck", "sh!t", "B1TCH", "a$$", "big ass", "Dick", "piss off"]) {
      expect(isAllowedName(n), n).toBe(false);
    }
  });

  it("blocks slurs and hate terms", () => {
    for (const n of ["n1gger", "faggot", "retard", "Hitler", "KKK", "cunt", "nazi"]) {
      expect(isAllowedName(n), n).toBe(false);
    }
  });
});
