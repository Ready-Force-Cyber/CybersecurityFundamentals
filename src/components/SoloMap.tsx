import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, stagger, useAnimate, useReducedMotion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  Check,
  ChevronRight,
  FileCheck,
  Flag,
  GraduationCap,
  KeyRound,
  Lightbulb,
  Lock,
  Map as MapIcon,
  RotateCcw,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import { cn } from "../lib/utils";
import {
  SOLO_DIFFICULTIES,
  type SoloDifficulty,
} from "../lib/questions";
import { SKILL_INFO } from "../lib/skill-info";
import { conceptStandardTags } from "../lib/standards";
import {
  SKILL_LEVELS,
  estimateMinutes,
  missionSize,
  nextLevelToPlay,
  type SkillLevel,
  type SkillProgress,
} from "../lib/campaign";
import { EMPTY_STATS, type RoundScore, type StatsBook } from "../lib/skill-stats";
import { DifficultyShift, useDifficultyShift } from "./DifficultyShift";

export const CONCEPTS = [
  { id: "art_of_defending", name: "Art of Defending", icon: "🛡️" },
  { id: "confidentiality", name: "Confidentiality", icon: "🤫" },
  { id: "integrity", name: "Integrity", icon: "✓" },
  { id: "availability", name: "Availability", icon: "⚡" },
  { id: "authentication", name: "Authentication", icon: "🔑" }
];

/** The same line icons the home page uses for each concept. */
export const CONCEPT_ICON_COMPONENTS: Record<string, LucideIcon> = {
  art_of_defending: ShieldCheck,
  confidentiality: Lock,
  integrity: FileCheck,
  availability: Activity,
  authentication: KeyRound,
};

/** One plain-language line per skill, shown when a student picks it on the map. */
export const CONCEPT_BLURBS: Record<string, string> = {
  art_of_defending:
    "Think like a defender: spot threats, stack up protections, and know what to do when something goes wrong.",
  confidentiality: "Keep private information private, so only the right people can see it.",
  integrity: "Make sure information stays accurate and isn't changed by someone who shouldn't change it.",
  availability: "Keep systems and data working and ready for the people who need them.",
  authentication: "Prove who you are online with strong passwords, passkeys and multi-factor sign-in.",
};

const DIFFICULTY_LABELS: Record<SoloDifficulty, string> = {
  all: "Mixed",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

/**
 * Each difficulty has its own colour, so the whole map changes with the level:
 * Mixed blue, Easy teal, Medium amber, Hard rose. Class names are written out
 * in full so Tailwind can find them. Text on a coloured fill uses a shade dark
 * enough for 4.5:1 contrast with white.
 */
interface LevelTheme {
  button: string;
  hover: string;
  dot: string;
  card: string;
  mapBorder: string;
  node: string;
  ping: string;
  panel: string;
  panelIcon: string;
  accent: string;
  cta: string;
  /** SVG colours (hex): the lane toward the next skill, open districts, the ground and its grid. */
  lane: string;
  blob: string;
  sky: string;
  grid: string;
}

const THEMES: Record<SoloDifficulty, LevelTheme> = {
  all: {
    button: "bg-blue-600 text-white",
    hover: "hover:bg-blue-50 hover:text-blue-700",
    dot: "bg-blue-600",
    card: "border-blue-200 shadow-blue-100/60",
    mapBorder: "border-blue-100",
    node: "bg-blue-600",
    ping: "bg-blue-400/50",
    panel: "bg-blue-50/60 border-blue-100",
    panelIcon: "border-blue-100 text-blue-600",
    accent: "text-blue-700",
    cta: "bg-blue-600 hover:bg-blue-700 text-white",
    lane: "#2563eb",
    blob: "#dbeafe",
    sky: "#eff6ff",
    grid: "#dbeafe",
  },
  easy: {
    button: "bg-teal-700 text-white",
    hover: "hover:bg-teal-50 hover:text-teal-800",
    dot: "bg-teal-500",
    card: "border-teal-200 shadow-teal-100/60",
    mapBorder: "border-teal-100",
    node: "bg-teal-600",
    ping: "bg-teal-400/50",
    panel: "bg-teal-50/60 border-teal-100",
    panelIcon: "border-teal-100 text-teal-600",
    accent: "text-teal-700",
    cta: "bg-teal-700 hover:bg-teal-800 text-white",
    lane: "#0d9488",
    blob: "#ccfbf1",
    sky: "#f0fdfa",
    grid: "#ccfbf1",
  },
  medium: {
    button: "bg-amber-700 text-white",
    hover: "hover:bg-amber-50 hover:text-amber-800",
    dot: "bg-amber-500",
    card: "border-amber-200 shadow-amber-100/60",
    mapBorder: "border-amber-100",
    node: "bg-amber-600",
    ping: "bg-amber-400/50",
    panel: "bg-amber-50/60 border-amber-100",
    panelIcon: "border-amber-200 text-amber-700",
    accent: "text-amber-700",
    cta: "bg-amber-700 hover:bg-amber-800 text-white",
    lane: "#d97706",
    blob: "#fef3c7",
    sky: "#fffbeb",
    grid: "#fef3c7",
  },
  hard: {
    button: "bg-rose-600 text-white",
    hover: "hover:bg-rose-50 hover:text-rose-700",
    dot: "bg-rose-500",
    card: "border-rose-200 shadow-rose-100/60",
    mapBorder: "border-rose-100",
    node: "bg-rose-600",
    ping: "bg-rose-400/50",
    panel: "bg-rose-50/60 border-rose-100",
    panelIcon: "border-rose-100 text-rose-600",
    accent: "text-rose-700",
    cta: "bg-rose-600 hover:bg-rose-700 text-white",
    lane: "#e11d48",
    blob: "#ffe4e6",
    sky: "#fff1f2",
    grid: "#ffe4e6",
  },
};

/** Colour changes on the map's SVG ease in with the rest of the page. */
const SVG_FADE = { transition: "fill 0.45s ease, stroke 0.45s ease, stop-color 0.45s ease" };

const CHALLENGE_ID = "all_topics";

// ---------------------------------------------------------------------------
// Map layout. Spots are placed in the map's own units (its viewBox); the
// buttons on top use the same numbers as percentages, so they line up with
// the drawn path at any size. A wide map for tablets and small laptops, a
// tall one for phones, and a squarer one that sits beside the skill guide on
// large screens.
// ---------------------------------------------------------------------------

type Point = { x: number; y: number };
interface MapLayout {
  width: number;
  height: number;
  start: Point;
  /** One spot per concept, in order, then the challenge trophy. */
  spots: Point[];
  /** Size of the soft district drawn around each spot, in map units. */
  blob: { rx: number; ry: number };
  /** Whether there is room for the word "Start" under the flag. */
  startLabel: boolean;
}

const WIDE: MapLayout = {
  width: 1000,
  height: 600,
  start: { x: 55, y: 520 },
  spots: [
    { x: 150, y: 420 },
    { x: 320, y: 190 },
    { x: 490, y: 410 },
    { x: 660, y: 180 },
    { x: 815, y: 400 },
    { x: 900, y: 180 },
  ],
  blob: { rx: 115, ry: 95 },
  startLabel: true,
};

/** Beside the guide: the path climbs from the bottom-left to the trophy. */
const SIDE: MapLayout = {
  width: 600,
  height: 640,
  start: { x: 60, y: 600 },
  spots: [
    { x: 165, y: 520 },
    { x: 430, y: 470 },
    { x: 185, y: 345 },
    { x: 435, y: 295 },
    { x: 175, y: 165 },
    { x: 440, y: 115 },
  ],
  blob: { rx: 110, ry: 80 },
  startLabel: false,
};

const TALL: MapLayout = {
  width: 400,
  height: 1060,
  start: { x: 45, y: 55 },
  spots: [
    { x: 120, y: 160 },
    { x: 280, y: 320 },
    { x: 120, y: 490 },
    { x: 280, y: 660 },
    { x: 120, y: 830 },
    { x: 280, y: 960 },
  ],
  blob: { rx: 120, ry: 85 },
  startLabel: false,
};

/** A smooth curve from b to c, shaped by the points either side (Catmull-Rom). */
function curve(a: Point, b: Point, c: Point, d: Point): string {
  const c1 = { x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6 };
  const c2 = { x: c.x - (d.x - b.x) / 6, y: c.y - (d.y - b.y) / 6 };
  return `M ${b.x} ${b.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${c.x} ${c.y}`;
}

/** True when the screen is at least `px` wide. */
function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(() =>
    typeof window === "undefined" || !window.matchMedia ? true : window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

type SpotStatus = "complete" | "next" | "open" | "empty" | "locked";

/** The colour of each level's mark, matching the difficulty buttons. */
const LEVEL_DOT: Record<SkillLevel, string> = {
  easy: "bg-teal-500",
  medium: "bg-amber-500",
  hard: "bg-rose-500",
};

const questionsText = (n: number) => `${n} question${n === 1 ? "" : "s"}`;
const scoreText = (score: RoundScore) => `${score.correct} of ${score.total} right`;
const dayText = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const minutesText = (n: number) => {
  const minutes = estimateMinutes(n);
  return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
};

interface SoloMapProps {
  unlockedConcepts: string[];
  completedConcepts: string[];
  /** Levels earned in each skill, keyed by concept id. */
  progress: Record<string, SkillProgress>;
  /** Best and latest missions, and questions to review, for each skill. */
  stats: StatsBook;
  /** The wording of each skill's questions to review, keyed by concept id. */
  reviewQuestions: Record<string, { id: string; question: string }[]>;
  /** Start a round of just the questions a learner still has to review. */
  onPractiseReview: (conceptId: string) => void;
  /** Clear everything saved for this learner on this device. */
  onResetProgress: () => void;
  /** Open the completion certificate (offered once every skill is complete). */
  onCertificate: () => void;
  /** Start a skill mission; `level` is given when it differs from `difficulty`. */
  onSelectConcept: (conceptId: string, level?: SoloDifficulty) => void;
  onSelectAllTopics: () => void;
  onBack: () => void;
  difficulty: SoloDifficulty;
  onDifficultyChange: (difficulty: SoloDifficulty) => void;
  /** Questions available per difficulty for the whole bank (all topics). */
  availability: Record<SoloDifficulty, number>;
  /** Questions available for each concept at the current difficulty. */
  conceptCounts: Record<string, number>;
}

export function SoloMap({
  unlockedConcepts,
  completedConcepts,
  progress,
  stats,
  reviewQuestions,
  onPractiseReview,
  onResetProgress,
  onCertificate,
  onSelectConcept,
  onSelectAllTopics,
  onBack,
  difficulty,
  onDifficultyChange,
  availability,
  conceptCounts,
}: SoloMapProps) {
  const allTopicsCount = availability[difficulty] ?? 0;
  const levelLabel = DIFFICULTY_LABELS[difficulty];
  const theme = THEMES[difficulty];

  // Changing the difficulty plays the full-screen level-change sequence (see
  // DifficultyShift). Behind it the map re-skins to the new level's colour:
  // the spots vanish under the flash, then pop back one after another as the
  // banner lets go.
  const reduceMotion = useReducedMotion();
  const [mapScope, animateMap] = useAnimate<HTMLDivElement>();
  const { shift, trigger: triggerShift } = useDifficultyShift();
  const changeDifficulty = (level: SoloDifficulty) => {
    if (level === difficulty) return;
    const { brief } = triggerShift(level, availability[level] ?? 0);
    onDifficultyChange(level);
    if (!reduceMotion && mapScope.current) {
      // The short version of the sequence gets a quicker pop to match.
      const hideAt = brief ? 0.05 : 0.6;
      const popAt = brief ? 0.3 : 1.5;
      spotsAnimation.current = animateMap([
        ["[data-spot]", { opacity: 0, scale: 0.3 }, { duration: 0.01, at: hideAt }],
        [
          "[data-spot]",
          { opacity: 1, scale: [0.3, 1.18, 1] },
          { duration: brief ? 0.35 : 0.5, ease: "easeOut", delay: stagger(brief ? 0.05 : 0.08), at: popAt },
        ],
      ]);
    }
  };
  // When the sequence ends (or is skipped), the spots must be back in place.
  const spotsAnimation = useRef<{ complete: () => void } | null>(null);
  useEffect(() => {
    if (shift === null) {
      spotsAnimation.current?.complete();
      spotsAnimation.current = null;
    }
  }, [shift]);
  const doneCount = CONCEPTS.filter((c) => completedConcepts.includes(c.id)).length;
  const levelsEarned = CONCEPTS.reduce((sum, c) => sum + (progress[c.id]?.earnedCount ?? 0), 0);
  const levelsTotal = CONCEPTS.reduce((sum, c) => sum + (progress[c.id]?.available ?? 0), 0);
  // Anything a reset would clear: skills, levels, or a played mission.
  const hasProgress =
    doneCount > 0 ||
    levelsEarned > 0 ||
    unlockedConcepts.length > 1 ||
    CONCEPTS.some((c) => (stats[c.id]?.attempts ?? 0) > 0 || (stats[c.id]?.toReview.length ?? 0) > 0);
  const [confirmReset, setConfirmReset] = useState(false);

  // The mission a skill offers right now: the learner's chosen difficulty
  // while that still earns something, otherwise the next level they have not
  // earned. A finished skill replays at the chosen difficulty.
  const missionOf = (conceptId: string): { level: SoloDifficulty; count: number } | null => {
    const p = progress[conceptId];
    if (!p) return null;
    const level = p.complete ? difficulty : nextLevelToPlay(p, difficulty);
    if (!level) return null;
    const count = missionSize(p, level);
    return count > 0 ? { level, count } : null;
  };
  const startMission = (conceptId: string) => {
    const mission = missionOf(conceptId);
    if (mission) onSelectConcept(conceptId, mission.level === difficulty ? undefined : mission.level);
  };

  // On a large screen the map sits beside the skill guide, so the learner can
  // watch the marker move while reading about the skill.
  const sideBySide = useMinWidth(1280);
  const wide = useMinWidth(768);
  const layout = sideBySide ? SIDE : wide ? WIDE : TALL;
  const pct = (p: Point) => ({
    left: `${(p.x / layout.width) * 100}%`,
    top: `${(p.y / layout.height) * 100}%`,
  });

  // Where the student is now: the first open skill they haven't finished.
  const nextIndex = CONCEPTS.findIndex(
    (c) => unlockedConcepts.includes(c.id) && !completedConcepts.includes(c.id),
  );

  const statusOf = (index: number): SpotStatus => {
    const id = CONCEPTS[index].id;
    if (!unlockedConcepts.includes(id)) return "locked";
    if (completedConcepts.includes(id)) return "complete";
    if ((conceptCounts[id] ?? 0) === 0) return "empty";
    return index === nextIndex ? "next" : "open";
  };

  const spotIds = [...CONCEPTS.map((c) => c.id), CHALLENGE_ID];
  const [selected, setSelected] = useState<string>(
    () => (nextIndex >= 0 ? CONCEPTS[nextIndex].id : CHALLENGE_ID),
  );
  // Which way the student moved along the path (1 forward, -1 back), so the
  // skill guide slides in from the side they are heading toward.
  const [direction, setDirection] = useState(1);
  const spotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const detailsRef = useRef<HTMLDivElement>(null);

  const select = (id: string) => {
    if (id === selected) return;
    setDirection(spotIds.indexOf(id) > spotIds.indexOf(selected) ? 1 : -1);
    setSelected(id);
  };

  // Tapping a spot on the map shows its guide. On a phone the guide sits below
  // a tall map, so bring it into view; on a wide screen only if it is cut off.
  // Side by side, the guide is already next to the map: only bring its top
  // back if the learner has scrolled away from it.
  const pick = (id: string) => {
    select(id);
    requestAnimationFrame(() => {
      const el = detailsRef.current;
      if (!el) return;
      const { top, bottom } = el.getBoundingClientRect();
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const behavior = reduce ? "auto" : "smooth";
      if (layout === SIDE) {
        if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start", behavior });
      } else if (layout === TALL) {
        if (top > window.innerHeight * 0.5) el.scrollIntoView({ block: "start", behavior });
      } else if (bottom > window.innerHeight) {
        el.scrollIntoView({ block: "nearest", behavior });
      }
    });
  };

  // Arrow keys walk along the path, like moving a piece on a board. The same
  // keys work on the map and on the skill guide's tabs.
  const onArrowKeys = (refs: { current: (HTMLButtonElement | null)[] }) => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const current = spotIds.indexOf(selected);
    const target = Math.min(spotIds.length - 1, Math.max(0, current + step));
    select(spotIds[target]);
    refs.current[target]?.focus();
  };

  // The road between each pair of spots, styled by how far the student got.
  const points = [layout.start, ...layout.spots];
  const roads = points.slice(0, -1).map((from, i) => {
    const d = curve(points[i - 1] ?? from, from, points[i + 1], points[i + 2] ?? points[i + 1]);
    // Road i runs from spot i-1 (or the start flag, for road 0) to spot i.
    const fromIndex = i - 1;
    const leftDone = fromIndex < 0 || completedConcepts.includes(CONCEPTS[fromIndex].id);
    const intoIndex = i;
    const intoDone = intoIndex < CONCEPTS.length && completedConcepts.includes(CONCEPTS[intoIndex].id);
    const kind: "walked" | "ahead" | "later" = leftDone ? (intoDone ? "walked" : "ahead") : "later";
    return { d, kind };
  });

  const blobFill: Record<SpotStatus | "challenge", string> = {
    complete: "#d1fae5",
    next: theme.blob,
    open: theme.blob,
    empty: "#e2e8f0",
    locked: "#e2e8f0",
    challenge: "#fef3c7",
  };

  const selectedIndex = CONCEPTS.findIndex((c) => c.id === selected);
  const selectedSpot = layout.spots[Math.max(0, spotIds.indexOf(selected))];

  // Changing skills: the guide slides the way the student moved, then its
  // parts rise in one after another. With reduced motion it only fades.
  const panelVariants = {
    enter: (dir: number) => ({ opacity: 0, x: reduceMotion ? 0 : dir * 56 }),
    center: {
      opacity: 1,
      x: 0,
      transition: {
        duration: 0.28,
        ease: "easeOut" as const,
        staggerChildren: reduceMotion ? 0 : 0.045,
        delayChildren: reduceMotion ? 0 : 0.04,
      },
    },
    exit: (dir: number) => ({ opacity: 0, x: reduceMotion ? 0 : dir * -56, transition: { duration: 0.16 } }),
  };
  const itemVariants = {
    enter: { opacity: 0, y: reduceMotion ? 0 : 14 },
    center: { opacity: 1, y: 0, transition: { duration: 0.3, ease: "easeOut" as const } },
  };
  const iconVariants = {
    enter: reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -30 },
    center: {
      opacity: 1,
      scale: 1,
      rotate: 0,
      transition: reduceMotion ? { duration: 0.2 } : { type: "spring" as const, stiffness: 320, damping: 15 },
    },
  };
  const glide = reduceMotion ? { duration: 0 } : { type: "spring" as const, stiffness: 190, damping: 22 };

  const STATUS_WORDS: Record<SpotStatus, string> = {
    complete: "Complete",
    next: "Up next",
    open: "Open",
    empty: "No questions",
    locked: "Locked",
  };
  const announcement =
    selected === CHALLENGE_ID
      ? "All Topics Challenge selected."
      : selectedIndex >= 0
        ? `${CONCEPTS[selectedIndex].name} selected. Skill ${selectedIndex + 1} of ${CONCEPTS.length}, ${STATUS_WORDS[statusOf(selectedIndex)].toLowerCase()}.`
        : "";

  return (
    <div className="flex-1 w-full max-w-4xl xl:max-w-none mx-auto flex flex-col gap-8 py-4 md:py-6">
      <DifficultyShift shift={shift} />
      <button
        onClick={onBack}
        className="self-start inline-flex items-center gap-2 px-3 py-2 -ml-3 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to home
      </button>

      {/* Header: what this page is, and the learner's next step, on one screen */}
      <div className="grid md:grid-cols-[minmax(0,1fr)_21rem] gap-5 md:gap-8 items-center px-1">
        <div className="space-y-3 text-center md:text-left">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-100 text-blue-700 font-semibold text-xs tracking-widest uppercase">
            <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            Solo Practice
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900">
            {/* One colour at every level: in the Hard level's red it read as an error. */}
            Your Cyber <span className="text-blue-600">Skills Map</span>
          </h1>
          <p className="text-slate-600 text-sm md:text-base leading-relaxed">
            Follow the path through the five core skills. Earn all three levels of a skill to complete it
            and open the road to the next.
          </p>
        </div>

        {/* Next step */}
        {(() => {
          const next = nextIndex >= 0 ? CONCEPTS[nextIndex] : null;
          const mission = next ? missionOf(next.id) : null;
          const nextProgress = next ? progress[next.id] : null;
          const NextIcon = next ? (CONCEPT_ICON_COMPONENTS[next.id] ?? ShieldCheck) : Trophy;
          const started = (nextProgress?.earnedCount ?? 0) > 0;
          const canPlay = next ? !!mission : allTopicsCount > 0;
          const pathComplete = doneCount === CONCEPTS.length;
          return (
            <section
              aria-labelledby="next-step-heading"
              className={cn("rounded-2xl bg-white border-2 shadow-lg p-4 space-y-3 transition-colors duration-500", theme.card)}
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "w-11 h-11 rounded-xl border flex items-center justify-center shrink-0",
                    next ? cn("bg-white", theme.panelIcon) : "bg-slate-900 border-slate-900 text-amber-300",
                  )}
                >
                  <NextIcon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 text-left">
                  <h2 id="next-step-heading" className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    {next ? (started ? "Keep going" : "Your next step") : "Path complete"}
                  </h2>
                  <p className="text-base font-extrabold text-slate-900 leading-tight truncate">
                    {next ? next.name : "All five skills complete"}
                  </p>
                  <p className="text-xs font-semibold text-slate-500">
                    {next
                      ? mission
                        ? `${DIFFICULTY_LABELS[mission.level]} · ${questionsText(mission.count)} · ${minutesText(mission.count)}`
                        : "No questions for this skill yet"
                      : allTopicsCount > 0
                        ? `All Topics Challenge · ${questionsText(Math.min(allTopicsCount, 10))}`
                        : `No ${levelLabel} questions yet`}
                  </p>
                </div>
              </div>
              <motion.button
                whileHover={canPlay ? { scale: 1.02 } : {}}
                whileTap={canPlay ? { scale: 0.98 } : {}}
                onClick={() => (next ? startMission(next.id) : allTopicsCount > 0 && onSelectAllTopics())}
                disabled={!canPlay}
                data-testid="continue-button"
                className={cn(
                  "w-full px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors",
                  "focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50",
                  canPlay ? cn(theme.cta, "shadow-md") : "bg-slate-200 text-slate-500 cursor-not-allowed",
                )}
              >
                {next ? (started ? "Continue" : "Start") : "Play the challenge"}
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </motion.button>
              {pathComplete && (
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={onCertificate}
                  data-testid="certificate-button"
                  className="w-full px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-900 shadow-md transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/50"
                >
                  <Award className="w-5 h-5" aria-hidden="true" /> Get your certificate
                </motion.button>
              )}
              <div className="space-y-1.5">
                <div
                  className="h-2 rounded-full bg-slate-200 overflow-hidden"
                  role="progressbar"
                  aria-label="Levels earned"
                  aria-valuemin={0}
                  aria-valuemax={levelsTotal}
                  aria-valuenow={levelsEarned}
                >
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                    style={{ width: `${levelsTotal > 0 ? (levelsEarned / levelsTotal) * 100 : 0}%` }}
                  />
                </div>
                <p className="text-xs font-semibold text-slate-500 text-left">
                  {doneCount} of {CONCEPTS.length} skills complete · {levelsEarned} of {levelsTotal} levels earned
                </p>
              </div>

              {/* Where progress lives, and how to clear it */}
              <div data-testid="saved-note" className="pt-2.5 border-t border-slate-100 text-left">
                {confirmReset ? (
                  <div role="alertdialog" aria-labelledby="reset-question" className="space-y-2">
                    <p id="reset-question" className="text-xs font-semibold text-slate-700 leading-relaxed">
                      Reset your progress? This clears your skills, levels, scores and review list on this device.
                      It cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setConfirmReset(false);
                          onResetProgress();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                      >
                        Yes, reset
                      </button>
                      <button
                        ref={(el) => el?.focus({ preventScroll: true })}
                        onClick={() => setConfirmReset(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
                      >
                        Keep my progress
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Your progress is saved in this browser, on this device only. It will not follow you to another
                    device or browser.
                    {hasProgress && (
                      <>
                        {" "}
                        <button
                          onClick={() => setConfirmReset(true)}
                          className="font-semibold text-slate-600 underline underline-offset-2 hover:text-rose-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
                        >
                          Reset my progress
                        </button>
                      </>
                    )}
                  </p>
                )}
              </div>
            </section>
          );
        })()}
      </div>

      {/* Difficulty selector */}
      <div className="flex flex-col items-center gap-3">
        <p id="difficulty-label" className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em]">
          Choose a difficulty
        </p>
        <div
          role="group"
          aria-labelledby="difficulty-label"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1.5 bg-white border border-slate-200 rounded-2xl shadow-sm"
        >
          {SOLO_DIFFICULTIES.map((level) => {
            const count = availability[level] ?? 0;
            const disabled = count === 0;
            const isSelected = difficulty === level;
            return (
              <button
                key={level}
                onClick={() => !disabled && changeDifficulty(level)}
                disabled={disabled}
                aria-pressed={isSelected}
                className={cn(
                  "px-4 py-2 rounded-xl text-sm font-bold leading-tight transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
                  isSelected
                    ? cn(THEMES[level].button, "shadow-sm")
                    : disabled
                      ? "text-slate-300 cursor-not-allowed"
                      : cn("text-slate-600", THEMES[level].hover),
                )}
              >
                <span
                  className={cn(
                    "inline-block w-2 h-2 rounded-full mr-1.5 align-middle -mt-0.5",
                    isSelected ? "bg-white/85" : disabled ? "bg-slate-200" : THEMES[level].dot,
                  )}
                  aria-hidden="true"
                />
                {DIFFICULTY_LABELS[level]}
                <span className={cn("block text-[11px] font-semibold", isSelected ? "text-white/80" : disabled ? "text-slate-300" : "text-slate-500")}>
                  {disabled ? "No questions yet" : questionsText(count)}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 text-center px-4">
          {difficulty === "all"
            ? "Mixed plays every level of a skill in one mission."
            : `${levelLabel} plays only the ${levelLabel.toLowerCase()} questions. Each skill has three levels to earn.`}
        </p>
      </div>

      {/* The map */}
      <section
        aria-labelledby="map-heading"
        className={cn(
          "relative bg-white border-2 rounded-3xl shadow-xl p-4 sm:p-6 transition-colors duration-500",
          "flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:gap-7 xl:items-start",
          theme.card,
        )}
      >
        {/* The map column stays in view while the guide beside it scrolls */}
        <div data-testid="map-column" className="space-y-5 xl:sticky xl:top-4">
        <div className="flex flex-col sm:flex-row xl:flex-col 2xl:flex-row sm:items-end xl:items-start 2xl:items-end justify-between gap-3 px-1">
          <div>
            <h2 id="map-heading" className="text-xl font-bold text-slate-900 tracking-tight">
              Skills map
            </h2>
            <p className="text-sm text-slate-500">
              Pick a spot on the map to see what's there.
              {/* Only for keyboards: a phone or tablet has no arrow keys. */}
              <span className="[@media(pointer:coarse)]:hidden"> Arrow keys move along the path.</span>
            </p>
          </div>
          <ul className="flex flex-wrap gap-3 text-xs font-semibold text-slate-600" aria-label="Map key">
            <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-emerald-500" />Complete</li>
            <li className="flex items-center gap-1.5"><span className={cn("w-3 h-3 rounded-full transition-colors duration-500", theme.node)} />Open</li>
            <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-slate-300" />Locked</li>
            <li className="flex items-center gap-1.5">
              <span className="inline-flex gap-0.5" aria-hidden="true">
                <span className="w-2 h-2 rounded-full bg-teal-500" />
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span className="w-2 h-2 rounded-full bg-slate-300" />
              </span>
              Levels earned
            </li>
          </ul>
        </div>

        <div
          className={cn("relative w-full rounded-2xl overflow-hidden border transition-colors duration-500", theme.mapBorder)}
          style={{ aspectRatio: `${layout.width} / ${layout.height}`, backgroundColor: theme.sky, transition: "background-color 0.45s ease" }}
          onKeyDown={onArrowKeys(spotRefs)}
        >
          {/* The map's spots are animated together when the difficulty changes */}
          <div ref={mapScope} className="absolute inset-0">
          {/* Terrain and roads (decorative; the buttons carry the meaning) */}
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="map-sky" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor={theme.sky} style={SVG_FADE} />
                <stop offset="1" stopColor="#f8fafc" />
              </linearGradient>
              <pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke={theme.grid} strokeWidth="1" style={SVG_FADE} />
              </pattern>
            </defs>
            <rect width={layout.width} height={layout.height} fill="url(#map-sky)" />
            <rect width={layout.width} height={layout.height} fill="url(#map-grid)" />

            {/* A soft district around each spot, tinted by its status */}
            {layout.spots.map((p, i) => (
              <ellipse
                key={`blob-${i}`}
                cx={p.x}
                cy={p.y}
                rx={layout.blob.rx}
                ry={layout.blob.ry}
                fill={i < CONCEPTS.length ? blobFill[statusOf(i)] : blobFill.challenge}
                opacity={0.75}
              />
            ))}

            {/* Road edge, then road surface */}
            {roads.map((r, i) => (
              <path key={`edge-${i}`} d={r.d} fill="none" stroke="#cbd5e1" strokeWidth={22} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ))}
            {roads.map((r, i) => (
              <path key={`surface-${i}`} d={r.d} fill="none" stroke="#ffffff" strokeWidth={18} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ))}
            {/* Lane markings: solid where walked, marching toward the next skill */}
            {roads.map((r, i) => (
              <path
                key={`lane-${i}`}
                d={r.d}
                fill="none"
                stroke={r.kind === "walked" ? "#10b981" : r.kind === "ahead" ? theme.lane : "#cbd5e1"}
                strokeWidth={r.kind === "walked" ? 6 : 4}
                strokeLinecap="round"
                strokeDasharray={r.kind === "walked" ? undefined : "2 10"}
                className={r.kind === "ahead" ? "map-march" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {/* The selection halo glides from skill to skill, then ripples where it lands */}
          <motion.div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            initial={false}
            animate={pct(selectedSpot)}
            transition={glide}
            aria-hidden="true"
          >
            <motion.span
              initial={false}
              animate={{ borderRadius: selected === CHALLENGE_ID ? 24 : 48 }}
              transition={glide}
              className="block w-20 h-20 sm:w-[5.75rem] sm:h-[5.75rem] bg-amber-300/30 border-4 border-amber-300 shadow-[0_0_0_10px_rgba(252,211,77,0.2)]"
            />
            {!reduceMotion && (
              <motion.span
                key={selected}
                initial={{ scale: 0.9, opacity: 0.7 }}
                animate={{ scale: 2, opacity: 0 }}
                transition={{ duration: 0.7, delay: 0.22, ease: "easeOut" }}
                className="absolute inset-0 rounded-full border-4 border-amber-300"
              />
            )}
          </motion.div>

          {/* Start flag */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 pointer-events-none"
            style={pct(layout.start)}
            aria-hidden="true"
          >
            <div className="w-9 h-9 rounded-full bg-white border-2 border-slate-200 text-slate-500 flex items-center justify-center shadow-sm">
              <Flag className="w-4 h-4" />
            </div>
            {layout.startLabel && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Start</span>
            )}
          </div>

          {/* Skill spots */}
          {CONCEPTS.map((concept, i) => {
            const status = statusOf(i);
            const Icon = CONCEPT_ICON_COMPONENTS[concept.id] ?? ShieldCheck;
            const isSelected = selected === concept.id;
            const spotProgress = progress[concept.id];
            const statusText = {
              complete: "complete",
              next: "up next",
              open: "open",
              empty: `no ${levelLabel} questions yet`,
              locked: "locked",
            }[status];
            return (
              <button
                key={concept.id}
                ref={(el) => { spotRefs.current[i] = el; }}
                onClick={() => pick(concept.id)}
                data-spot
                aria-pressed={isSelected}
                aria-label={`Skill ${i + 1}: ${concept.name}, ${statusText}${
                  status !== "locked" && spotProgress && spotProgress.available > 0
                    ? `, ${spotProgress.earnedCount} of ${spotProgress.available} levels earned`
                    : ""
                }`}
                className="absolute -translate-x-1/2 -translate-y-1/2 group rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/60"
                style={pct(layout.spots[i])}
              >
                {status === "next" && (
                  <span className={cn("absolute inset-0 rounded-full motion-safe:animate-ping", theme.ping)} aria-hidden="true" />
                )}
                <motion.span
                  whileHover={{ scale: 1.08, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  animate={{ scale: isSelected ? (reduceMotion ? 1.12 : [1, 1.26, 1.12]) : 1 }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={cn(
                    "relative w-14 h-14 sm:w-16 sm:h-16 rounded-full border-4 flex items-center justify-center shadow-lg transition-colors",
                    status === "complete" && "bg-emerald-500 border-white text-white",
                    (status === "next" || status === "open") && cn(theme.node, "border-white text-white"),
                    status === "empty" && "bg-slate-300 border-white text-white",
                    status === "locked" && "bg-slate-100 border-slate-200 text-slate-400",
                  )}
                >
                  <Icon className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
                  {/* Number or status badge */}
                  <span
                    className={cn(
                      "absolute -top-1 -right-1 w-6 h-6 rounded-full border-2 border-white text-[11px] font-extrabold flex items-center justify-center",
                      status === "complete" ? "bg-emerald-700 text-white" : status === "locked" ? "bg-slate-400 text-white" : "bg-slate-900 text-white",
                    )}
                    aria-hidden="true"
                  >
                    {status === "complete" ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : status === "locked" ? <Lock className="w-3 h-3" /> : i + 1}
                  </span>
                </motion.span>

                {/* Name tag */}
                <span
                  className={cn(
                    "absolute top-full left-1/2 -translate-x-1/2 mt-2 whitespace-nowrap px-2.5 py-1 rounded-lg border text-xs font-bold shadow-sm",
                    isSelected ? "bg-slate-900 text-white border-slate-900" : "bg-white/95 border-slate-200",
                    !isSelected && (status === "locked" ? "text-slate-500" : "text-slate-800"),
                  )}
                  aria-hidden="true"
                >
                  {concept.name}
                  {status !== "locked" && spotProgress && spotProgress.available > 0 && (
                    <span className="inline-flex gap-0.5 ml-1.5 align-middle -mt-0.5" data-testid="level-pips">
                      {SKILL_LEVELS.filter((level) => spotProgress.levels[level].total > 0).map((level) => (
                        <span
                          key={level}
                          className={cn(
                            "w-2 h-2 rounded-full",
                            spotProgress.levels[level].earned ? LEVEL_DOT[level] : isSelected ? "bg-white/25" : "bg-slate-300",
                          )}
                        />
                      ))}
                    </span>
                  )}
                </span>

                {/* "You are here" marker walks to the next skill */}
                {i === nextIndex && (
                  <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 pointer-events-none" aria-hidden="true">
                    <motion.span
                      layoutId="map-you"
                      animate={{ y: [0, -4, 0] }}
                      transition={{ y: { duration: 1.6, repeat: Infinity, ease: "easeInOut" } }}
                      className="flex flex-col items-center"
                    >
                      <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-900 text-[10px] font-extrabold uppercase tracking-wider shadow">
                        You
                      </span>
                      <span className="w-0 h-0 border-x-[5px] border-x-transparent border-t-[6px] border-t-amber-400" />
                    </motion.span>
                  </span>
                )}
              </button>
            );
          })}

          {/* The trophy at the end: the all-topics challenge, open any time */}
          <button
            ref={(el) => { spotRefs.current[CONCEPTS.length] = el; }}
            onClick={() => pick(CHALLENGE_ID)}
            data-spot
            aria-pressed={selected === CHALLENGE_ID}
            aria-label={`All Topics Challenge, ${allTopicsCount > 0 ? "open any time" : `no ${levelLabel} questions yet`}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/60"
            style={pct(layout.spots[CONCEPTS.length])}
          >
            <motion.span
              whileHover={{ scale: 1.08, rotate: -3 }}
              whileTap={{ scale: 0.95 }}
              animate={{ scale: selected === CHALLENGE_ID ? (reduceMotion ? 1.12 : [1, 1.26, 1.12]) : 1 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className={cn(
                "relative w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-2xl border-4 border-white flex items-center justify-center shadow-xl",
                allTopicsCount > 0 ? "bg-slate-900 text-amber-300" : "bg-slate-300 text-white",
              )}
            >
              <Trophy className="w-8 h-8" aria-hidden="true" />
            </motion.span>
            <span
              className={cn(
                "absolute top-full left-1/2 -translate-x-1/2 mt-2 whitespace-nowrap px-2.5 py-1 rounded-lg border text-xs font-bold shadow-sm",
                selected === CHALLENGE_ID ? "bg-slate-900 text-white border-slate-900" : "bg-amber-50 text-amber-900 border-amber-200",
              )}
              aria-hidden="true"
            >
              All Topics
            </span>
          </button>
          </div>

        </div>
        </div>

        {/* Skill guide: jump between skills, read what each is about, start its mission */}
        <div ref={detailsRef} data-testid="guide-column" className="space-y-3 scroll-mt-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 px-1 pt-1">
            <h2 id="guide-heading" className="text-xl font-bold text-slate-900 tracking-tight">
              Skill guide
            </h2>
            <p className="text-sm text-slate-500">What each skill is about, and where it's used.</p>
          </div>

          {/* One tab per spot on the map. The white pill slides to the chosen one. */}
          <div
            role="group"
            aria-labelledby="guide-heading"
            onKeyDown={onArrowKeys(tabRefs)}
            className="grid grid-cols-3 sm:grid-cols-6 auto-rows-fr gap-1 p-1.5 rounded-2xl bg-slate-100 border border-slate-200"
          >
            {spotIds.map((id, i) => {
              const isChallenge = id === CHALLENGE_ID;
              const status = isChallenge ? null : statusOf(i);
              const TabIcon = isChallenge ? Trophy : (CONCEPT_ICON_COMPONENTS[id] ?? ShieldCheck);
              const name = isChallenge ? "All Topics" : CONCEPTS[i].name;
              const isSelected = selected === id;
              return (
                <button
                  key={id}
                  ref={(el) => { tabRefs.current[i] = el; }}
                  onClick={() => select(id)}
                  aria-pressed={isSelected}
                  aria-label={
                    isChallenge
                      ? "Guide: All Topics Challenge"
                      : `Guide: skill ${i + 1}, ${name}, ${STATUS_WORDS[status ?? "open"].toLowerCase()}`
                  }
                  className="relative min-h-12 rounded-xl px-1 py-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                >
                  {isSelected && (
                    <motion.span
                      layoutId="skill-tab-pill"
                      transition={glide}
                      className="absolute inset-0 rounded-xl bg-white border border-slate-200 shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cn(
                      "relative flex flex-col items-center gap-1 transition-colors",
                      isSelected ? "text-slate-900" : "text-slate-500 group-hover:text-slate-800",
                    )}
                    aria-hidden="true"
                  >
                    <span className="relative">
                      <TabIcon
                        className={cn(
                          "w-5 h-5 transition-colors duration-300",
                          isSelected &&
                            (isChallenge ? "text-amber-600" : status === "complete" ? "text-emerald-600" : status === "locked" ? "text-slate-500" : theme.accent),
                        )}
                      />
                      {status === "complete" && (
                        <span className="absolute -top-1.5 -right-2.5 w-3.5 h-3.5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" strokeWidth={3.5} />
                        </span>
                      )}
                      {status === "locked" && (
                        <span className="absolute -top-1.5 -right-2.5 w-3.5 h-3.5 rounded-full bg-slate-400 text-white flex items-center justify-center">
                          <Lock className="w-2 h-2" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    {/* The name shows at every size: an icon alone leaves a learner guessing */}
                    <span data-testid="tab-name" className="block text-[11px] md:text-xs font-bold leading-tight text-center">{name}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Screen readers hear the change in one short line, not the whole guide */}
          <p className="sr-only" aria-live="polite">{announcement}</p>

          <div className="overflow-hidden rounded-2xl">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              {selected === CHALLENGE_ID ? (
                <motion.div
                  key={CHALLENGE_ID}
                  custom={direction}
                  variants={panelVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  className="p-5 sm:p-6 rounded-2xl bg-slate-900 text-white space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                    <motion.div
                      variants={iconVariants}
                      className="w-14 h-14 rounded-2xl bg-white/10 border border-white/10 text-amber-300 flex items-center justify-center shrink-0"
                    >
                      <Trophy className="w-7 h-7" aria-hidden="true" />
                    </motion.div>
                    <motion.div variants={itemVariants} className="flex-1 space-y-1">
                      <p className="text-xs font-bold uppercase tracking-widest text-blue-300">Mixed practice · open any time</p>
                      <h3 className="text-2xl font-extrabold tracking-tight">All Topics Challenge</h3>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {allTopicsCount > 0
                          ? `Test yourself across all five skills: ${questionsText(Math.min(allTopicsCount, 10))} at ${levelLabel}, ${minutesText(Math.min(allTopicsCount, 10))}.`
                          : `No ${levelLabel} questions yet. Try another difficulty.`}
                      </p>
                    </motion.div>
                    <motion.button
                      variants={itemVariants}
                      whileHover={allTopicsCount > 0 ? { scale: 1.02 } : {}}
                      whileTap={allTopicsCount > 0 ? { scale: 0.98 } : {}}
                      onClick={() => allTopicsCount > 0 && onSelectAllTopics()}
                      disabled={allTopicsCount === 0}
                      className={cn(
                        "shrink-0 px-6 py-3.5 rounded-2xl font-bold flex items-center justify-center gap-2 transition-colors",
                        "focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50",
                        allTopicsCount > 0 ? "bg-white text-slate-900 hover:bg-blue-50" : "bg-white/10 text-slate-500 cursor-not-allowed",
                      )}
                    >
                      Start Challenge <ChevronRight className="w-5 h-5" aria-hidden="true" />
                    </motion.button>
                  </div>

                  <motion.div variants={itemVariants} className="rounded-xl bg-white/5 border border-white/10 px-4 py-3.5">
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400">The big question</p>
                    <p className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight">
                      Can you use all five skills together?
                    </p>
                  </motion.div>

                  <motion.div variants={itemVariants} className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400">What it covers</p>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2">
                      {CONCEPTS.map((c) => {
                        const CoverIcon = CONCEPT_ICON_COMPONENTS[c.id] ?? ShieldCheck;
                        const done = completedConcepts.includes(c.id);
                        return (
                          <li key={c.id} className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 flex md:flex-col items-center md:items-start gap-2 md:gap-1.5">
                            <CoverIcon className={cn("w-4 h-4 shrink-0", done ? "text-emerald-300" : "text-blue-300")} aria-hidden="true" />
                            <span className="text-sm font-semibold leading-tight flex-1">{c.name}</span>
                            <span className={cn("text-xs font-semibold", done ? "text-emerald-300" : "text-slate-400")}>
                              {done
                                ? "Skill complete"
                                : `${progress[c.id]?.earnedCount ?? 0} of ${progress[c.id]?.available ?? 0} levels`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </motion.div>

                  <motion.p variants={itemVariants} className="text-sm text-slate-300 leading-relaxed">
                    Real problems rarely fit one skill. This challenge mixes them up, so you have to work out which
                    one each question is really about. Good for a quick check before class or a final review.
                  </motion.p>
                </motion.div>
              ) : selectedIndex >= 0 ? (
                (() => {
                  const concept = CONCEPTS[selectedIndex];
                  const info = SKILL_INFO[concept.id];
                  const aligned = conceptStandardTags(concept.id);
                  const status = statusOf(selectedIndex);
                  const Icon = CONCEPT_ICON_COMPONENTS[concept.id] ?? ShieldCheck;
                  const skill = progress[concept.id];
                  const record = stats[concept.id] ?? EMPTY_STATS;
                  const review = reviewQuestions[concept.id] ?? [];
                  const mission = missionOf(concept.id);
                  const canStart = status !== "locked" && !!mission;
                  const otherLevel = !!mission && mission.level !== difficulty;
                  const previous = CONCEPTS[selectedIndex - 1];
                  const accent =
                    status === "complete" ? "text-emerald-700" : status === "next" || status === "open" ? theme.accent : "text-slate-600";
                  return (
                    <motion.div
                      key={concept.id}
                      custom={direction}
                      variants={panelVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      className={cn(
                        "p-5 sm:p-6 rounded-2xl border space-y-5",
                        status === "complete" ? "bg-emerald-50 border-emerald-200" : status === "locked" ? "bg-slate-50 border-slate-200" : theme.panel,
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                        <motion.div
                          variants={iconVariants}
                          className={cn(
                            "w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 shadow-sm",
                            status === "complete"
                              ? "bg-white border-emerald-200 text-emerald-600"
                              : status === "locked"
                                ? "bg-white border-slate-200 text-slate-400"
                                : cn("bg-white", theme.panelIcon),
                          )}
                        >
                          <Icon className="w-7 h-7" aria-hidden="true" />
                        </motion.div>
                        <motion.div variants={itemVariants} className="flex-1 space-y-1">
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                            Skill {String(selectedIndex + 1).padStart(2, "0")}
                            {" · "}
                            <span className={accent}>{STATUS_WORDS[status]}</span>
                          </p>
                          <h3 className="text-2xl font-extrabold text-slate-900 tracking-tight">{concept.name}</h3>
                          <p className="text-sm text-slate-600 leading-relaxed">{CONCEPT_BLURBS[concept.id]}</p>
                          <p className="text-xs font-semibold text-slate-500 pt-1">
                            {status === "locked"
                              ? `Complete ${previous?.name ?? "the skill before"} to open this one.`
                              : !mission
                                ? `No ${levelLabel} questions yet. Try another difficulty.`
                                : `${status === "complete" ? "Play again" : "Next mission"}: ${DIFFICULTY_LABELS[mission.level]} · ${questionsText(mission.count)} · ${minutesText(mission.count)}`}
                          </p>
                        </motion.div>
                        <motion.button
                          variants={itemVariants}
                          whileHover={canStart ? { scale: 1.02 } : {}}
                          whileTap={canStart ? { scale: 0.98 } : {}}
                          onClick={() => canStart && startMission(concept.id)}
                          disabled={!canStart}
                          className={cn(
                            "shrink-0 px-6 py-3.5 rounded-2xl font-bold flex items-center justify-center gap-2 transition-colors",
                            "focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50",
                            !canStart
                              ? "bg-slate-200 text-slate-500 cursor-not-allowed"
                              : status === "complete"
                                ? "bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                : cn(theme.cta, "shadow-md"),
                          )}
                        >
                          {status === "locked" ? (
                            <>
                              <Lock className="w-4 h-4" aria-hidden="true" /> Locked
                            </>
                          ) : status === "complete" ? (
                            <>
                              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Play again
                            </>
                          ) : (
                            <>
                              {otherLevel && mission
                                ? `Play ${DIFFICULTY_LABELS[mission.level]} level`
                                : (skill?.earnedCount ?? 0) > 0
                                  ? "Continue mission"
                                  : "Start mission"}{" "}
                              <ChevronRight className="w-5 h-5" aria-hidden="true" />
                            </>
                          )}
                        </motion.button>
                      </div>

                      {/* Levels: what "complete" takes, and how far along the learner is */}
                      {status !== "locked" && skill && skill.available > 0 && (
                        <motion.div
                          variants={itemVariants}
                          data-testid="skill-levels"
                          className="rounded-xl bg-white border border-slate-200/70 px-4 py-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Your progress</p>
                            <p className="text-xs font-semibold text-slate-500">
                              {skill.complete
                                ? "Every level earned"
                                : `${skill.earnedCount} of ${skill.available} earned`}
                            </p>
                          </div>
                          <ul className="grid grid-cols-3 gap-2">
                            {SKILL_LEVELS.map((level) => {
                              const l = skill.levels[level];
                              return (
                                <li
                                  key={level}
                                  className={cn(
                                    "rounded-lg border px-2.5 py-2 text-center sm:text-left",
                                    l.earned ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200",
                                  )}
                                >
                                  <p className="flex items-center justify-center sm:justify-start gap-1.5 text-sm font-bold text-slate-900">
                                    {l.earned ? (
                                      <Check className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={3} aria-hidden="true" />
                                    ) : (
                                      <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", l.total > 0 ? LEVEL_DOT[level] : "bg-slate-300")} aria-hidden="true" />
                                    )}
                                    {DIFFICULTY_LABELS[level]}
                                  </p>
                                  <p className={cn("text-xs font-semibold", l.earned ? "text-emerald-700" : "text-slate-500")}>
                                    {l.earned ? "Earned" : l.total === 0 ? "No questions yet" : `${l.mastered} of ${l.needed} right`}
                                  </p>
                                </li>
                              );
                            })}
                          </ul>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Answer a level's questions correctly to earn it. Earn every level to complete the skill
                            {selectedIndex < CONCEPTS.length - 1 ? ` and open ${CONCEPTS[selectedIndex + 1].name}.` : "."}
                          </p>

                          {/* How the missions went */}
                          {record.attempts > 0 && record.last && record.best ? (
                            <dl
                              data-testid="skill-scores"
                              className={cn(
                                "grid gap-2 pt-1 border-t border-slate-100",
                                record.bestPoints !== null ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3",
                              )}
                            >
                              <div className="pt-2.5">
                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Last mission</dt>
                                <dd className="text-sm font-bold text-slate-900">{scoreText(record.last)}</dd>
                                <dd className="text-xs text-slate-500">{dayText(record.last.at)}</dd>
                              </div>
                              <div className="pt-2.5">
                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Best mission</dt>
                                <dd className="text-sm font-bold text-slate-900">{scoreText(record.best)}</dd>
                                <dd className="text-xs text-slate-500">{dayText(record.best.at)}</dd>
                              </div>
                              <div className="pt-2.5">
                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Missions played</dt>
                                <dd className="text-sm font-bold text-slate-900">{record.attempts}</dd>
                              </div>
                              {record.bestPoints !== null && (
                                <div className="pt-2.5" data-testid="best-points">
                                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Best points</dt>
                                  <dd className="text-sm font-bold text-slate-900">{record.bestPoints}</dd>
                                  <dd className="text-xs text-slate-500">in one mission</dd>
                                </div>
                              )}
                            </dl>
                          ) : (
                            <p className="text-xs text-slate-500 pt-2.5 border-t border-slate-100">
                              Your scores will show here after your first mission.
                            </p>
                          )}

                          {/* What to go back over */}
                          {review.length > 0 ? (
                            <div data-testid="skill-review" className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2">
                              <p className="text-sm font-bold text-amber-900">
                                {review.length === 1 ? "1 question to review" : `${review.length} questions to review`}
                              </p>
                              <ul className="space-y-1.5">
                                {review.slice(0, 3).map((q) => (
                                  <li key={q.id} className="flex gap-2 text-sm text-slate-700 leading-snug">
                                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                    <span className="line-clamp-2">{q.question}</span>
                                  </li>
                                ))}
                              </ul>
                              {review.length > 3 && (
                                <p className="text-xs font-semibold text-amber-900">and {review.length - 3} more</p>
                              )}
                              <button
                                onClick={() => onPractiseReview(concept.id)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/50"
                              >
                                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                                {review.length === 1 ? "Practice this question" : `Practice these ${review.length} questions`}
                              </button>
                            </div>
                          ) : record.attempts > 0 ? (
                            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                              <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                              Nothing to review. No missed questions are waiting.
                            </p>
                          ) : null}
                        </motion.div>
                      )}

                      {info && (
                        <>
                          <motion.div variants={itemVariants} className="rounded-xl bg-white border border-slate-200/70 px-4 py-3.5">
                            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">The big question</p>
                            <p className={cn("mt-0.5 text-lg sm:text-xl font-bold tracking-tight", accent)}>{info.bigQuestion}</p>
                          </motion.div>

                          <div className="grid md:grid-cols-3 gap-3">
                            <motion.div variants={itemVariants} className="rounded-xl bg-white border border-slate-200/70 p-4 space-y-3">
                              <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <Target className={cn("w-4 h-4", accent)} aria-hidden="true" /> You'll practice
                              </h4>
                              <ul className="space-y-2">
                                {info.practise.map((line) => (
                                  <li key={line} className="flex gap-2 text-sm text-slate-700 leading-snug">
                                    <Check className={cn("w-4 h-4 mt-0.5 shrink-0", accent)} strokeWidth={3} aria-hidden="true" />
                                    {line}
                                  </li>
                                ))}
                              </ul>
                            </motion.div>

                            <motion.div variants={itemVariants} className="rounded-xl bg-white border border-slate-200/70 p-4 space-y-3">
                              <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <Lightbulb className={cn("w-4 h-4", accent)} aria-hidden="true" /> In real life
                              </h4>
                              <p className="text-sm text-slate-700 leading-relaxed">{info.realLife}</p>
                            </motion.div>

                            <motion.div variants={itemVariants} className="rounded-xl bg-white border border-slate-200/70 p-4 space-y-3">
                              <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <BookOpen className={cn("w-4 h-4", accent)} aria-hidden="true" /> Words to know
                              </h4>
                              <dl className="space-y-2">
                                {info.terms.map((t) => (
                                  <div key={t.term}>
                                    <dt className="text-sm font-bold text-slate-900">{t.term}</dt>
                                    <dd className="text-sm text-slate-600 leading-snug">{t.meaning}</dd>
                                  </div>
                                ))}
                              </dl>
                            </motion.div>
                          </div>

                          <motion.div variants={itemVariants} className="flex flex-wrap items-center gap-2">
                            <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-500 mr-1">
                              <Briefcase className="w-3.5 h-3.5" aria-hidden="true" /> Jobs that use this skill
                            </h4>
                            {info.jobs.map((job) => (
                              <span key={job} className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">
                                {job}
                              </span>
                            ))}
                          </motion.div>

                          {/* Standards alignment: for instructors and funders as much as learners */}
                          {aligned.length > 0 && (
                            <motion.div variants={itemVariants} data-testid="skill-standards" className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-500 mr-1">
                                  <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" /> Aligned to
                                </h4>
                                {aligned.map((tag) => (
                                  <span
                                    key={tag.label}
                                    title={tag.title}
                                    className={cn(
                                      "px-2.5 py-1 rounded-lg border text-xs font-semibold",
                                      tag.anchor === "student"
                                        ? "bg-sky-50 border-sky-200 text-sky-800"
                                        : "bg-white border-slate-200 text-slate-700",
                                    )}
                                  >
                                    {tag.label}
                                  </span>
                                ))}
                              </div>
                              {/* A tooltip never shows on a phone, so the meanings are also a tap away */}
                              <details className="group text-xs text-slate-600">
                                <summary className="inline-flex cursor-pointer items-center gap-1 rounded font-semibold text-slate-600 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50">
                                  <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
                                  What these standards mean
                                </summary>
                                <ul className="mt-2 space-y-1 pl-4 list-disc leading-relaxed">
                                  {aligned.map((tag) => (
                                    <li key={tag.label}>{tag.title}</li>
                                  ))}
                                </ul>
                                <p className="mt-2 leading-relaxed text-slate-500">
                                  CSTA and ISTE are student-learning standards. NICE is the U.S. cybersecurity workforce
                                  framework. Alignment is at the category level, and the short descriptions are summaries,
                                  not the official wording.
                                </p>
                              </details>
                            </motion.div>
                          )}
                        </>
                      )}
                    </motion.div>
                  );
                })()
              ) : null}
            </AnimatePresence>
          </div>
        </div>
      </section>
    </div>
  );
}
