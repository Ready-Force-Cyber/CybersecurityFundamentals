import { describe, it, expect } from "vitest";
import {
  DIFFICULTY_THEMES,
  DIFFICULTY_SHIFT_MS,
  DIFFICULTY_SHIFT_BRIEF_MS,
  LEVEL_SOUNDS,
  LEVEL_SOUND_MAX_VOLUME,
  levelSoundWeight,
} from "../src/lib/difficulty-theme";
import { SOLO_DIFFICULTIES } from "../src/lib/questions";

describe("DIFFICULTY_THEMES", () => {
  it("has a theme for every difficulty a learner can pick", () => {
    expect(Object.keys(DIFFICULTY_THEMES).sort()).toEqual([...SOLO_DIFFICULTIES].sort());
  });

  it("gives every level a name, a tagline and two hex colours", () => {
    for (const level of SOLO_DIFFICULTIES) {
      const theme = DIFFICULTY_THEMES[level];
      expect(theme.label.trim()).not.toBe("");
      expect(theme.tagline.trim()).not.toBe("");
      // Six-digit hex: the sequence appends an alpha pair to these.
      expect(theme.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(theme.deep).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("gives every level its own colour", () => {
    const colors = SOLO_DIFFICULTIES.map((l) => DIFFICULTY_THEMES[l].color);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it("makes the repeat version under a second, and much shorter than the full one", () => {
    expect(DIFFICULTY_SHIFT_BRIEF_MS).toBeLessThan(1000);
    expect(DIFFICULTY_SHIFT_BRIEF_MS).toBeLessThan(DIFFICULTY_SHIFT_MS / 2);
  });

  it("keeps the sequence short", () => {
    expect(DIFFICULTY_SHIFT_MS).toBeGreaterThan(1000);
    expect(DIFFICULTY_SHIFT_MS).toBeLessThanOrEqual(3000);
  });
});

describe("LEVEL_SOUNDS", () => {
  const { easy, medium, hard, all } = LEVEL_SOUNDS;

  it("has a sound for every difficulty a learner can pick", () => {
    expect(Object.keys(LEVEL_SOUNDS).sort()).toEqual([...SOLO_DIFFICULTIES].sort());
  });

  it("gets more intense from Easy to Medium to Hard", () => {
    expect(easy.intensity).toBeLessThan(medium.intensity);
    expect(medium.intensity).toBeLessThan(hard.intensity);
    expect(levelSoundWeight(easy)).toBeLessThan(levelSoundWeight(medium));
    expect(levelSoundWeight(medium)).toBeLessThan(levelSoundWeight(hard));
  });

  it("builds each part as the difficulty goes up", () => {
    // Louder, longer sweep that starts lower.
    expect(easy.whoosh.volume).toBeLessThan(medium.whoosh.volume);
    expect(medium.whoosh.volume).toBeLessThan(hard.whoosh.volume);
    expect(hard.whoosh.from).toBeLessThan(easy.whoosh.from);
    // A bigger chord.
    expect(easy.chord.notes.length).toBeLessThan(medium.chord.notes.length);
    expect(medium.chord.notes.length).toBeLessThan(hard.chord.notes.length);
    // The low thump: none on Easy, heavier on Hard.
    expect(easy.impact).toBeUndefined();
    expect(medium.impact!.volume).toBeLessThan(hard.impact!.volume);
  });

  it("keeps Mixed between Easy and Hard", () => {
    expect(levelSoundWeight(all)).toBeGreaterThan(levelSoundWeight(easy));
    expect(levelSoundWeight(all)).toBeLessThan(levelSoundWeight(hard));
  });

  it("never plays any one sound too loud, and fits inside the sequence", () => {
    for (const level of SOLO_DIFFICULTIES) {
      const s = LEVEL_SOUNDS[level];
      const volumes = [s.whoosh.volume, s.swell?.volume ?? 0, s.impact?.volume ?? 0, s.chord.volume, s.sparkle.volume];
      for (const v of volumes) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(LEVEL_SOUND_MAX_VOLUME);
      }
      // The chord starts 0.95 s in; it should be over soon after the banner goes.
      expect(950 + s.chord.duration * 1000).toBeLessThanOrEqual(DIFFICULTY_SHIFT_MS);
    }
  });
});
