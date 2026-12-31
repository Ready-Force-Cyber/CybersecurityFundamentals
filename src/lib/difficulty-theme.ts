import type { SoloDifficulty } from "./questions";

/**
 * Each difficulty tier owns a colour, the way each stake level in a game
 * re-skins the whole table. The overlay uses the raw colours; the selectors
 * use the Tailwind classes (kept as literals so Tailwind can see them).
 */
export interface DifficultyTheme {
  label: string;
  /** Short line shown above the tier name during the transition. */
  tagline: string;
  /** Main tier colour. */
  color: string;
  /** Darker shade for text outlines and depth. */
  deep: string;
  /** Classes for the selected button of this tier. */
  activeButton: string;
  /** Classes for a soft tier-coloured page glow. */
  glow: string;
}

export const DIFFICULTY_THEMES: Record<SoloDifficulty, DifficultyTheme> = {
  all: {
    label: "Mixed",
    tagline: "Every level in play",
    color: "#2563eb",
    deep: "#1e3a8a",
    activeButton: "bg-blue-600 text-white border-blue-700 shadow-blue-500/40",
    glow: "from-blue-400/25",
  },
  easy: {
    label: "Easy",
    tagline: "Warm-up level",
    color: "#059669",
    deep: "#064e3b",
    activeButton: "bg-emerald-600 text-white border-emerald-700 shadow-emerald-500/40",
    glow: "from-emerald-400/25",
  },
  medium: {
    label: "Medium",
    tagline: "Stepping it up",
    color: "#d97706",
    deep: "#78350f",
    activeButton: "bg-amber-600 text-white border-amber-700 shadow-amber-500/40",
    glow: "from-amber-400/25",
  },
  hard: {
    label: "Hard",
    tagline: "Expert level",
    color: "#e11d48",
    deep: "#881337",
    activeButton: "bg-rose-600 text-white border-rose-700 shadow-rose-500/40",
    glow: "from-rose-400/25",
  },
};

/** How long the full tier-change sequence runs, in milliseconds. */
export const DIFFICULTY_SHIFT_MS = 2400;
