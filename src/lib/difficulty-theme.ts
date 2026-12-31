import type { SoloDifficulty } from "./questions";

/**
 * Each difficulty level owns a colour, the way each stake level in a game
 * re-skins the whole table. These are the raw colours the level-change
 * sequence paints with; they match the skills map's own level colours
 * (Mixed blue, Easy teal, Medium amber, Hard rose).
 */
export interface DifficultyTheme {
  label: string;
  /** Short line shown above the level name during the transition. */
  tagline: string;
  /** Main level colour. */
  color: string;
  /** Darker shade for text outlines and depth. */
  deep: string;
}

export const DIFFICULTY_THEMES: Record<SoloDifficulty, DifficultyTheme> = {
  all: { label: "Mixed", tagline: "Every level in play", color: "#2563eb", deep: "#1e3a8a" },
  easy: { label: "Easy", tagline: "Warm-up level", color: "#0d9488", deep: "#134e4a" },
  medium: { label: "Medium", tagline: "Stepping it up", color: "#d97706", deep: "#78350f" },
  hard: { label: "Hard", tagline: "Expert level", color: "#e11d48", deep: "#881337" },
};

/** How long the full level-change sequence runs, in milliseconds. */
export const DIFFICULTY_SHIFT_MS = 2400;

/**
 * How long the short version runs. The full sequence plays the first time in
 * a visit; after that a level change gets this quick banner, so switching
 * levels back and forth does not mean sitting through the show each time.
 */
export const DIFFICULTY_SHIFT_BRIEF_MS = 900;

// ---- The sound of each level ------------------------------------------------
//
// The level-change sound gets bigger as the difficulty goes up: Easy is a soft
// chime, Medium adds a swell and a low thump, Hard is a longer, deeper build
// with a heavy hit and an echo. Mixed sits with Medium. The timings match the
// picture: the whoosh runs into the flash and the chord lands with the banner.

type Wave = "sine" | "triangle" | "sawtooth" | "square";

export interface LevelSound {
  /** 1 (gentlest) to 3 (most intense). */
  intensity: 1 | 2 | 3;
  /** The rising sweep into the flash. */
  whoosh: { type: Wave; from: number; to: number; duration: number; volume: number };
  /** A filtered swell under the flash. */
  swell?: { notes: number[]; type: Wave; duration: number; volume: number; filter: number };
  /** A low thump as the banner lands. */
  impact?: { from: number; to: number; duration: number; volume: number };
  /** The chord that lands with the banner; `echo` repeats it an octave up. */
  chord: { notes: number[]; type: Wave; duration: number; volume: number; echo?: boolean };
  /** High notes as the sparkles fly, one after another. */
  sparkle: { notes: number[]; volume: number };
}

/** No single sound goes above this, however intense the level. */
export const LEVEL_SOUND_MAX_VOLUME = 0.2;

export const LEVEL_SOUNDS: Record<SoloDifficulty, LevelSound> = {
  easy: {
    intensity: 1,
    whoosh: { type: "sine", from: 260, to: 780, duration: 0.5, volume: 0.018 },
    chord: { notes: [523.25, 659.25, 783.99], type: "sine", duration: 0.8, volume: 0.04 },
    sparkle: { notes: [1568], volume: 0.02 },
  },
  all: {
    intensity: 2,
    whoosh: { type: "sawtooth", from: 180, to: 1400, duration: 0.55, volume: 0.03 },
    swell: { notes: [220, 330, 440], type: "triangle", duration: 0.35, volume: 0.05, filter: 2400 },
    chord: { notes: [523.25, 659.25, 783.99, 1046.5], type: "sine", duration: 0.9, volume: 0.06 },
    sparkle: { notes: [2093, 3136], volume: 0.028 },
  },
  medium: {
    intensity: 2,
    whoosh: { type: "sawtooth", from: 180, to: 1400, duration: 0.55, volume: 0.03 },
    swell: { notes: [220, 330, 440], type: "triangle", duration: 0.35, volume: 0.05, filter: 2400 },
    impact: { from: 110, to: 55, duration: 0.3, volume: 0.09 },
    chord: { notes: [523.25, 659.25, 783.99, 1046.5], type: "sine", duration: 0.9, volume: 0.06 },
    sparkle: { notes: [2093, 3136], volume: 0.028 },
  },
  hard: {
    intensity: 3,
    whoosh: { type: "sawtooth", from: 110, to: 1900, duration: 0.7, volume: 0.045 },
    swell: { notes: [146.83, 220, 293.66, 440], type: "sawtooth", duration: 0.45, volume: 0.06, filter: 3200 },
    impact: { from: 95, to: 38, duration: 0.5, volume: 0.18 },
    chord: { notes: [261.63, 392, 523.25, 783.99, 1046.5], type: "triangle", duration: 1.2, volume: 0.075, echo: true },
    sparkle: { notes: [2093, 2637, 3136], volume: 0.035 },
  },
};

/**
 * A rough measure of how much sound a level makes: each part's volume times
 * the number of notes in it. Used to check that the levels really do build.
 */
export function levelSoundWeight(sound: LevelSound): number {
  return (
    sound.whoosh.volume +
    (sound.swell ? sound.swell.volume * sound.swell.notes.length : 0) +
    (sound.impact?.volume ?? 0) +
    sound.chord.volume * sound.chord.notes.length * (sound.chord.echo ? 1.5 : 1) +
    sound.sparkle.volume * sound.sparkle.notes.length
  );
}
