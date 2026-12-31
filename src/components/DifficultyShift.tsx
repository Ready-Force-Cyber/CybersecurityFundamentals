import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { SoloDifficulty } from "../lib/questions";
import {
  DIFFICULTY_SHIFT_BRIEF_MS,
  DIFFICULTY_SHIFT_MS,
  DIFFICULTY_THEMES,
  LEVEL_SOUNDS,
} from "../lib/difficulty-theme";
import { audio } from "../lib/audio";

export interface DifficultyShiftEvent {
  /** Increments on every change so a rapid second click restarts the show. */
  id: number;
  level: SoloDifficulty;
  /** Questions available at the new level, shown in the banner. */
  count: number;
  /** The short version: every level change after the first in a visit. */
  brief: boolean;
}

// The full show plays once per visit (per page load), wherever it is
// triggered from. After that, level changes get the short banner.
let fullShownThisVisit = false;

/**
 * Drives the level-change sequence. Call `trigger` when the difficulty
 * actually changes; render `<DifficultyShift shift={shift} />` once.
 *
 * `trigger` says whether it played the short version, so the caller can time
 * anything it animates alongside. A click, tap or Escape skips the sequence.
 */
export function useDifficultyShift() {
  const [shift, setShift] = useState<DifficultyShiftEvent | null>(null);
  const nextId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trigger = useCallback((level: SoloDifficulty, count: number): { brief: boolean } => {
    const brief = fullShownThisVisit;
    fullShownThisVisit = true;
    nextId.current += 1;
    setShift({ id: nextId.current, level, count, brief });
    audio.playLevelShift(LEVEL_SOUNDS[level], brief);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShift(null), brief ? DIFFICULTY_SHIFT_BRIEF_MS : DIFFICULTY_SHIFT_MS);
    return { brief };
  }, []);

  // Skip: the sequence never blocks the page, so a click lands on whatever is
  // underneath as well as ending the show.
  const active = shift !== null;
  useEffect(() => {
    if (!active) return;
    const skip = () => {
      if (timer.current) clearTimeout(timer.current);
      audio.stopLevelShift();
      setShift(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("pointerdown", skip);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return { shift, trigger };
}

const COLS = 8;
const ROWS = 5;
const TOTAL = DIFFICULTY_SHIFT_MS / 1000;
/** Convert seconds on the sequence timeline into a 0..1 keyframe position. */
const at = (seconds: number) => seconds / TOTAL;

// Fixed scatter so the sparkle spray looks hand-placed, not random per render.
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.21;
  const distance = 26 + ((i * 37) % 22);
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance * 0.62,
    size: 6 + ((i * 5) % 9),
    delay: (i % 6) * 0.035,
  };
});

/**
 * Full-screen tier-change sequence, modelled on a game re-skinning itself
 * when the stake level changes:
 *
 *   0.00s  the screen tints toward the new tier colour
 *   0.15s  tiles flip to white in a diagonal sweep
 *   0.55s  flash, with a starburst of rays
 *   0.80s  the tiles clear, revealing the new tier's colour wash
 *   0.95s  the tier banner slams in oversized with a glow
 *   1.75s  it shrinks away in a spray of sparkles
 *
 * Purely decorative: it never takes pointer events, and under reduced motion
 * it collapses to a short, flash-free banner fade. It plays in full once per
 * visit; later level changes get BriefShift.
 */
export function DifficultyShift({ shift }: { shift: DifficultyShiftEvent | null }) {
  const reducedMotion = useReducedMotion();

  return createPortal(
    <AnimatePresence>
      {shift &&
        (reducedMotion ? (
          <ReducedShift key={shift.id} shift={shift} />
        ) : shift.brief ? (
          <BriefShift key={shift.id} shift={shift} />
        ) : (
          <FullShift key={shift.id} shift={shift} />
        ))}
    </AnimatePresence>,
    document.body,
  );
}

function Banner({ shift }: { shift: DifficultyShiftEvent }) {
  const theme = DIFFICULTY_THEMES[shift.level];
  return (
    <div className="flex flex-col items-center text-center select-none">
      <span
        className="mb-2 rounded-full px-5 py-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-[0.3em] text-white shadow-lg"
        style={{ backgroundColor: theme.deep }}
      >
        {theme.tagline}
      </span>
      <span
        className="font-black uppercase italic leading-none tracking-tight text-white text-[min(17vw,9rem)]"
        style={{
          WebkitTextStroke: `0.04em ${theme.deep}`,
          paintOrder: "stroke fill",
          textShadow: `0 0.06em 0 ${theme.deep}, 0 0 0.5em ${theme.color}`,
        }}
      >
        {theme.label}
      </span>
      <span
        className="mt-3 rounded-2xl border-2 border-white/70 px-6 py-2 text-base sm:text-2xl font-black uppercase tracking-widest text-white shadow-xl"
        style={{ backgroundColor: theme.color }}
      >
        Loaded with {shift.count} question{shift.count === 1 ? "" : "s"}
      </span>
    </div>
  );
}

function ReducedShift({ shift }: { shift: DifficultyShiftEvent }) {
  return (
    <motion.div
      aria-hidden
      data-testid="difficulty-shift"
      className="fixed inset-0 z-[200] pointer-events-none flex items-center justify-center bg-white/70"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <Banner shift={shift} />
    </motion.div>
  );
}

/** The short version: a colour wash and the banner, in and out in under a second. */
function BriefShift({ shift }: { shift: DifficultyShiftEvent }) {
  const theme = DIFFICULTY_THEMES[shift.level];
  const seconds = DIFFICULTY_SHIFT_BRIEF_MS / 1000;
  return (
    <motion.div
      aria-hidden
      data-testid="difficulty-shift"
      data-brief="true"
      className="fixed inset-0 z-[200] pointer-events-none overflow-hidden"
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
    >
      <motion.div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, ${theme.color}cc 0%, ${theme.color}66 45%, ${theme.deep}33 100%)`,
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 1, 0] }}
        transition={{ duration: seconds, times: [0, 0.18, 0.7, 1], ease: "easeOut" }}
      />
      <motion.div
        className="absolute inset-0 flex items-center justify-center"
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: [0, 1, 1, 0], scale: [0.6, 1.06, 1, 0.9] }}
        transition={{ duration: seconds, times: [0, 0.2, 0.72, 1], ease: "easeOut" }}
      >
        <Banner shift={shift} />
      </motion.div>
    </motion.div>
  );
}

function FullShift({ shift }: { shift: DifficultyShiftEvent }) {
  const theme = DIFFICULTY_THEMES[shift.level];

  return (
    <motion.div
      aria-hidden
      data-testid="difficulty-shift"
      className="fixed inset-0 z-[200] pointer-events-none overflow-hidden"
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      {/* 1. Tint: the whole screen leans toward the new tier colour. */}
      <motion.div
        className="absolute inset-0"
        style={{ backgroundColor: theme.color }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.5, 0.5, 0] }}
        transition={{ duration: TOTAL, times: [0, at(0.18), at(0.6), at(0.9)], ease: "easeOut" }}
      />

      {/* 2. Tile wipe: sweeps in from the bottom-right, clears the same way. */}
      <div
        className="absolute inset-0 grid"
        style={{
          gridTemplateColumns: `repeat(${COLS}, 1fr)`,
          gridTemplateRows: `repeat(${ROWS}, 1fr)`,
        }}
      >
        {Array.from({ length: COLS * ROWS }, (_, i) => {
          const col = i % COLS;
          const row = Math.floor(i / COLS);
          const order = COLS - 1 - col + (ROWS - 1 - row);
          return (
            <motion.div
              key={i}
              className="bg-[#fffbe6]"
              initial={{ opacity: 0, scale: 0.4, rotateX: 90 }}
              animate={{
                opacity: [0, 1, 1, 0],
                scale: [0.4, 1.02, 1.02, 1],
                rotateX: [90, 0, 0, 0],
              }}
              transition={{
                duration: 0.85,
                times: [0, 0.3, 0.72, 1],
                delay: 0.15 + order * 0.028,
                ease: "easeOut",
              }}
            />
          );
        })}
      </div>

      {/* 3. Starburst rays exploding out of the flash. */}
      <motion.div
        className="absolute left-1/2 top-1/2 h-[220vmax] w-[220vmax] -translate-x-1/2 -translate-y-1/2"
        style={{
          background: `repeating-conic-gradient(from 0deg, ${theme.color} 0deg 7deg, transparent 7deg 18deg)`,
          maskImage: "radial-gradient(circle, transparent 4%, black 14%, transparent 62%)",
          WebkitMaskImage: "radial-gradient(circle, transparent 4%, black 14%, transparent 62%)",
        }}
        initial={{ opacity: 0, scale: 0.15, rotate: 0 }}
        animate={{ opacity: [0, 0.85, 0.5, 0], scale: [0.15, 0.7, 1.05, 1.3], rotate: 40 }}
        transition={{ duration: 1.5, delay: 0.5, times: [0, 0.2, 0.6, 1], ease: "easeOut" }}
      />

      {/* 4. The new tier's colour wash behind the banner. */}
      <motion.div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, ${theme.color}cc 0%, ${theme.color}66 45%, ${theme.deep}33 100%)`,
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0, 1, 1, 0] }}
        transition={{
          duration: TOTAL,
          times: [0, at(0.7), at(0.95), at(1.8), 1],
          ease: "easeInOut",
        }}
      />

      {/* 5. Glow burst that the banner rides in on. */}
      <motion.div
        className="absolute left-1/2 top-1/2 h-[90vmin] w-[90vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(253,224,71,0.85) 28%, rgba(253,224,71,0) 68%)",
        }}
        initial={{ opacity: 0, scale: 0.2 }}
        animate={{ opacity: [0, 1, 0.75, 0], scale: [0.2, 1.5, 1.25, 0.3] }}
        transition={{ duration: 1.3, delay: 0.9, times: [0, 0.22, 0.65, 1], ease: "easeOut" }}
      />

      {/* 6. Banner: slams in oversized, holds, then shrinks away upward. */}
      <motion.div
        className="absolute inset-0 flex items-center justify-center"
        initial={{ opacity: 0, scale: 0.2 }}
        animate={{
          opacity: [0, 1, 1, 1, 0],
          scale: [0.2, 1.22, 1, 1.04, 0.35],
          y: ["0%", "0%", "0%", "0%", "-28%"],
        }}
        transition={{
          duration: 1.4,
          delay: 0.92,
          times: [0, 0.2, 0.32, 0.72, 1],
          ease: "easeOut",
        }}
      >
        <Banner shift={shift} />
      </motion.div>

      {/* How to get past it. */}
      <motion.p
        className="absolute bottom-6 inset-x-0 text-center text-xs font-bold uppercase tracking-[0.25em] text-white"
        style={{ textShadow: `0 1px 3px ${theme.deep}` }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.9, 0.9, 0] }}
        transition={{ duration: 1.6, delay: 0.35, times: [0, 0.2, 0.8, 1] }}
      >
        Click or tap to skip
      </motion.p>

      {/* 7. Sparkle spray as the banner lets go. */}
      {SPARKS.map((spark, i) => (
        <motion.span
          key={i}
          className="absolute left-1/2 top-1/2 block bg-white"
          style={{
            width: spark.size,
            height: spark.size,
            marginLeft: -spark.size / 2,
            marginTop: -spark.size / 2,
            clipPath:
              "polygon(50% 0%, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0% 50%, 38% 38%)",
            boxShadow: `0 0 12px 4px ${theme.color}`,
          }}
          initial={{ opacity: 0, x: 0, y: 0, scale: 0 }}
          animate={{
            opacity: [0, 1, 1, 0],
            x: `${spark.x}vw`,
            y: `${spark.y}vh`,
            scale: [0, 1.8, 1.2, 0],
            rotate: 180,
          }}
          transition={{ duration: 0.75, delay: 1.6 + spark.delay, ease: "easeOut" }}
        />
      ))}
    </motion.div>
  );
}
