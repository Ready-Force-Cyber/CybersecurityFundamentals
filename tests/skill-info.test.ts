import { describe, it, expect } from "vitest";
import { SKILL_INFO } from "../src/lib/skill-info";
import { CONCEPTS } from "../src/components/SoloMap";

describe("SKILL_INFO", () => {
  it("covers every skill on the map, and nothing else", () => {
    expect(Object.keys(SKILL_INFO).sort()).toEqual(CONCEPTS.map((c) => c.id).sort());
  });

  it("gives every skill a full guide", () => {
    for (const c of CONCEPTS) {
      const info = SKILL_INFO[c.id];
      expect(info.bigQuestion.trim().endsWith("?"), `${c.id} bigQuestion`).toBe(true);
      expect(info.practise, `${c.id} practise`).toHaveLength(3);
      expect(info.terms, `${c.id} terms`).toHaveLength(3);
      expect(info.jobs, `${c.id} jobs`).toHaveLength(3);
      expect(info.realLife.length, `${c.id} realLife`).toBeGreaterThan(40);
      for (const line of info.practise) expect(line.trim()).not.toBe("");
      for (const t of info.terms) {
        expect(t.term.trim()).not.toBe("");
        expect(t.meaning.trim()).not.toBe("");
      }
    }
  });

  it("doesn't repeat a word to know across skills", () => {
    const all = Object.values(SKILL_INFO).flatMap((i) => i.terms.map((t) => t.term.toLowerCase()));
    expect(new Set(all).size).toBe(all.length);
  });
});
