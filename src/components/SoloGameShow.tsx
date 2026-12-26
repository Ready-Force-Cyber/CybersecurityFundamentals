import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Layers,
  ListChecks,
  LogOut,
  ShieldCheck,
  Target,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from "lucide-react";
import { cn } from "../lib/utils";
import { audio } from "../lib/audio";
import { learnerStandardTags } from "../lib/standards";
import { SKILL_INFO } from "../lib/skill-info";
import { SKILL_LEVELS, goalSentence, roundGoals, type LevelProgress, type SkillLevel } from "../lib/campaign";
import type { Question } from "../constants";
import type { AnswerReveal } from "../lib/api";
import {
  WHEEL,
  BANKRUPT_PENALTY,
  createSoloGameShowState,
  soloContinue,
  spinWheel,
  applySpin,
  applyAnswer,
} from "../lib/gameshow";
import { Podium } from "./Podium";
import { GameWheel, nextWheelRotation, SPIN_SECONDS } from "./Wheel";
import { CONCEPTS, CONCEPT_ICON_COMPONENTS } from "./SoloMap";

// Solo practice as a one-player game show: spin the wheel to set what the
// next question is worth, answer it, bank the points. Same wheel and scoring
// as the class game show. The learner still attempts every question in the
// set — hazards cost points or a spin, never a question — and there is no
// countdown, so nobody is rushed through the reading.

export interface SoloHistoryEntry {
  question: Question;
  correct: boolean;
  /** Seconds from the question appearing to the answer being chosen. */
  timeTaken: number;
}

export interface SoloGameShowProps {
  /** What is being practised, e.g. "Art of Defending" or "All Topics". */
  title: string;
  /** The questions for this round, in order. Sent without their answers. */
  questions: Question[];
  /** Ask the server to grade one answer. */
  check: (questionId: string, answer: string) => Promise<AnswerReveal>;
  onFinish: (result: { score: number; history: SoloHistoryEntry[] }) => void;
  onExit: () => void;
  reducedMotion?: boolean;
  /**
   * What this mission can earn: the skill's levels as they stood before the
   * round, and the questions already answered correctly. Left out for rounds
   * that earn nothing (the All Topics challenge).
   */
  goal?: { levels: Record<SkillLevel, LevelProgress>; masteredIds: string[] };
  /** Whether sound effects are on, and how to change that. */
  sound: boolean;
  onSoundChange: (on: boolean) => void;
}

type Stage = "idle" | "spinning" | "hazard" | "question" | "checking" | "feedback";

/**
 * Ref callback that focuses an element when it mounts, without scrolling.
 * (The `autoFocus` attribute scrolls the page to the element, which pushed
 * the header off-screen.) Module-level so its identity is stable and it runs
 * on mount only, not on every render.
 */
const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];

/** Shared look for the information cards on the dark stage. */
const CARD = "rounded-2xl border border-white/10 bg-slate-950/75 backdrop-blur-sm";
const LABEL = "text-xs font-bold uppercase tracking-[0.16em] text-slate-400";

const DIFFICULTY: Record<string, { label: string; dot: string }> = {
  easy: { label: "Easy", dot: "bg-teal-400" },
  medium: { label: "Medium", dot: "bg-amber-400" },
  hard: { label: "Hard", dot: "bg-rose-400" },
};

/** Everything the screen shows about one of the five skills. */
function skillOf(conceptId: string | undefined) {
  const index = CONCEPTS.findIndex((c) => c.id === conceptId);
  if (index < 0) return null;
  const id = CONCEPTS[index].id;
  return {
    id,
    index,
    name: CONCEPTS[index].name,
    Icon: CONCEPT_ICON_COMPONENTS[id] ?? ShieldCheck,
    info: SKILL_INFO[id],
  };
}

export function SoloGameShow({
  title,
  questions: incoming,
  check,
  onFinish,
  onExit,
  reducedMotion = false,
  goal,
  sound,
  onSoundChange,
}: SoloGameShowProps) {
  // Keep the set we started with: the bank can be refetched mid-round, which
  // would otherwise reshuffle the options under the learner.
  const [questions] = useState(() => incoming);
  const [game, setGame] = useState(createSoloGameShowState);
  const [stage, setStageState] = useState<Stage>("idle");
  // The stage as it is right now. A button that is fading out still holds the
  // handler from its last render, so a quick second click on it would act on
  // an old stage (and skip a question). Handlers check this instead.
  const stageNow = useRef<Stage>("idle");
  const setStage = (next: Stage) => {
    stageNow.current = next;
    setStageState(next);
  };
  const finished = useRef(false);
  const [qIndex, setQIndex] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [reveal, setReveal] = useState<AnswerReveal | null>(null);
  const [awarded, setAwarded] = useState(0);
  const [setbackLoss, setSetbackLoss] = useState(0);
  /** A Setback also cancels an armed Double; say so rather than drop it silently. */
  const [setbackTookDouble, setSetbackTookDouble] = useState(false);
  // Why the last check failed: offline, or the question is live in a class.
  const [checkError, setCheckError] = useState<false | "network" | "locked">(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  /** Right/wrong for each question answered so far, for the progress dots. */
  const [results, setResults] = useState<boolean[]>([]);

  const root = useRef<HTMLDivElement>(null);
  const history = useRef<SoloHistoryEntry[]>([]);
  const shownAt = useRef(0);
  const landTimer = useRef<number | null>(null);

  const stopTimers = () => {
    if (landTimer.current !== null) window.clearTimeout(landTimer.current);
    landTimer.current = null;
  };
  useEffect(() => stopTimers, []);

  // When it is time to spin again, bring the wheel back into view: on a small
  // screen the learner has usually scrolled down to read the explanation.
  useEffect(() => {
    if (stage !== "idle") return;
    root.current?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
  }, [stage, reducedMotion]);

  const score = game.teams[0]?.score ?? 0;
  const question = questions[qIndex];

  // What this round practises. A mission is one skill; the All Topics
  // challenge and a second-chance round mix several. In a mixed round the
  // skill behind a question is only named after it is answered, because for
  // some questions naming the skill would give the answer away.
  const roundSkills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of questions) counts.set(String(q.concept), (counts.get(String(q.concept)) ?? 0) + 1);
    return [...counts].flatMap(([id, count]) => {
      const skill = skillOf(id);
      return skill ? [{ ...skill, count }] : [];
    });
  }, [questions]);
  const roundSkill = roundSkills.length === 1 ? roundSkills[0] : null;
  const questionSkill = skillOf(question?.concept as string | undefined);
  const HeaderIcon = roundSkill?.Icon ?? Layers;
  const rightCount = results.filter(Boolean).length;
  const total = questions.length;
  const isLast = qIndex >= total - 1;
  const segment = game.spin;

  // Which level(s) this round plays, and how close the learner is to earning
  // each. Points are for fun; a level is earned by right answers.
  const roundLevels = useMemo(
    () => SKILL_LEVELS.filter((level) => questions.some((q) => q.difficulty === level)),
    [questions],
  );
  const levelText =
    roundLevels.length === 1 ? `${DIFFICULTY[roundLevels[0]].label} level` : roundLevels.length > 1 ? "Mixed levels" : null;
  const [goalAtStart] = useState(() => goal);
  const goals = useMemo(
    () =>
      goalAtStart
        ? roundGoals(goalAtStart.levels, goalAtStart.masteredIds, questions, results).map((g) => ({
            ...g,
            label: DIFFICULTY[g.level].label,
          }))
        : [],
    [goalAtStart, questions, results],
  );
  const goalLine = goalSentence(goals, (level) => DIFFICULTY[level].label);

  const spin = () => {
    if (stageNow.current !== "idle" || !question) return;
    const landed = spinWheel();
    const index = WHEEL.findIndex((s) => s.id === landed.id);
    setRotation((r) => nextWheelRotation(r, index));
    setStage("spinning");
    setConfirmLeave(false);

    const land = () => {
      stopTimers();
      if (landed.kind === "points") {
        setGame((g) => applySpin(g, landed, question.id));
        setPicked(null);
        setReveal(null);
        setCheckError(false);
        shownAt.current = Date.now();
        setStage("question");
      } else {
        if (landed.kind === "bankrupt") {
          setSetbackLoss(Math.min(score, BANKRUPT_PENALTY));
          setSetbackTookDouble(game.doubleNext);
        }
        setGame((g) => applySpin(g, landed, null));
        setStage("hazard");
      }
    };

    if (reducedMotion) {
      land();
    } else {
      // The wheel's own ticks (one per segment passing the pointer) drive
      // the sound; this timer only lands the result once it has stopped.
      landTimer.current = window.setTimeout(land, SPIN_SECONDS * 1000);
    }
  };

  const answer = async (option: string) => {
    if (stageNow.current !== "question" || !question) return;
    setPicked(option);
    setCheckError(false);
    setStage("checking");
    try {
      const res = await check(question.id, option);
      const next = applyAnswer(game, res.correct);
      setGame(next);
      setAwarded((next.teams[0]?.score ?? 0) - score);
      history.current.push({
        question,
        correct: res.correct,
        timeTaken: Math.max(0, Math.round((Date.now() - shownAt.current) / 1000)),
      });
      setResults((r) => [...r, res.correct]);
      setReveal(res);
      setStage("feedback");
      if (res.correct) {
        audio.playCorrect();
        if (!reducedMotion) {
          confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 }, colors: ["#22c55e", "#fbbf24", "#ffffff"] });
        }
      } else {
        audio.playIncorrect();
      }
    } catch (err: any) {
      // Grading happens on the server, so it can fail (e.g. offline), or the
      // question may be on screen in a live class game (its answer is hidden
      // until that round ends). Put the question back and let them try again.
      setPicked(null);
      setCheckError(err?.status === 423 ? "locked" : "network");
      setStage("question");
    }
  };

  /** Move on from a hazard card or from answer feedback. */
  const proceed = () => {
    if (stageNow.current === "hazard") {
      setGame((g) => soloContinue(g, total - qIndex));
      setStage("idle");
      return;
    }
    if (stageNow.current !== "feedback") return;
    if (isLast) {
      if (finished.current) return;
      finished.current = true;
      onFinish({ score, history: history.current });
      return;
    }
    setGame((g) => soloContinue(g, total - (qIndex + 1)));
    setQIndex((i) => i + 1);
    setStage("idle");
  };

  if (total === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
        <p className="text-xl font-bold text-white">No questions here yet</p>
        <p className="text-slate-400">Pick another skill or difficulty.</p>
        <button
          onClick={onExit}
          className="px-5 py-3 rounded-xl bg-white text-black font-bold hover:bg-slate-200 transition-colors"
        >
          Back to the skills path
        </button>
      </div>
    );
  }

  const showingQuestion = stage === "question" || stage === "checking" || stage === "feedback";
  const worth = segment?.kind === "points" ? segment.value * (game.doubleNext ? 2 : 1) : 0;

  // One short line for screen readers each time the game moves on.
  const announcement =
    stage === "spinning"
      ? "Spinning the wheel."
      : stage === "hazard" && segment
        ? hazardText(segment.kind, setbackLoss, setbackTookDouble).title
        : stage === "question" && segment
          ? `The wheel landed on ${segment.label}. This question is worth ${worth} points.`
          : stage === "feedback" && reveal
            ? reveal.correct
              ? `Correct. You scored ${awarded} points. Your score is ${score}.`
              : `Not quite. The correct answer is: ${(reveal.correctAnswer ?? "").replace(/[.!?]+$/, "")}. Your score is ${score}.`
            : "";

  return (
    <div ref={root} className="flex-1 flex flex-col gap-5 scroll-mt-4">
      {/* Header: the skill being practised, where you are, your score */}
      <div className={cn(CARD, "flex flex-wrap items-center gap-x-3 sm:gap-x-6 gap-y-3 sm:gap-y-4 p-4 sm:p-5")}>
        {/* Below a large screen the header is two short rows: the skill with
            the sound and leave buttons, then progress and score. That keeps
            the skill's name whole, and the wheel and spin button (or the
            question) on the first screen. */}
        <div className="order-1 min-w-[10rem] sm:min-w-[60%] lg:min-w-0 flex-1 flex items-center gap-3.5">
          <span
            className="hidden sm:flex h-12 w-12 shrink-0 rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300 items-center justify-center"
            aria-hidden="true"
          >
            <HeaderIcon className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
              Solo practice · {roundSkill ? `Skill ${roundSkill.index + 1} of ${CONCEPTS.length}` : "Mixed skills"}
              {levelText && <span data-testid="round-level"> · {levelText}</span>}
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">{title}</h1>
            {roundSkill?.info && (
              <p className="hidden sm:block text-sm text-slate-300 leading-snug">{roundSkill.info.bigQuestion}</p>
            )}
          </div>
        </div>

        <div className="order-3 lg:order-2 flex-1 min-w-[9rem] lg:flex-none lg:w-52">
          <div className="flex items-baseline justify-between gap-3">
            <p className={LABEL}>
              Question {Math.min(qIndex + 1, total)} of {total}
            </p>
            {results.length > 0 && (
              <p className="text-xs font-bold text-emerald-300">
                {rightCount} of {results.length} right
              </p>
            )}
          </div>
          <ol className="mt-2 flex gap-1" aria-hidden="true">
            {questions.map((q, i) => (
              <li
                key={q.id}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  i < results.length
                    ? results[i]
                      ? "bg-emerald-400"
                      : "bg-rose-400"
                    : i === qIndex
                      ? "bg-amber-400"
                      : "bg-white/15",
                )}
              />
            ))}
          </ol>
        </div>

        <div className="order-4 lg:order-3 text-right">
          <p className={LABEL}>Score</p>
          <motion.p
            key={score}
            initial={reducedMotion ? false : { scale: 1.25 }}
            animate={{ scale: 1 }}
            className="text-2xl font-black font-mono tabular-nums text-white leading-tight"
          >
            {score}
          </motion.p>
        </div>

        <div className="order-2 lg:order-4 flex items-center gap-2">
        <button
          onClick={() => onSoundChange(!sound)}
          aria-pressed={sound}
          aria-label="Sound"
          title={sound ? "Sound is on. Click to turn it off." : "Sound is off. Click to turn it on."}
          data-testid="sound-toggle"
          className={cn(
            "inline-flex items-center gap-2 p-2.5 rounded-xl border transition-colors",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300",
            sound
              ? "bg-white/5 border-white/10 text-slate-200 hover:text-white hover:bg-white/10"
              : "bg-rose-500/10 border-rose-400/30 text-rose-200 hover:bg-rose-500/20",
          )}
        >
          {sound ? <Volume2 className="w-5 h-5" aria-hidden="true" /> : <VolumeX className="w-5 h-5" aria-hidden="true" />}
          <span className="hidden sm:inline text-xs font-bold" aria-hidden="true">
            {sound ? "Sound on" : "Sound off"}
          </span>
        </button>

        {confirmLeave ? (
          <div className="flex items-center gap-2" role="alertdialog" aria-label="Leave this round?">
            <span className="text-xs text-slate-300">Leave this round?</span>
            <button
              onClick={() => setConfirmLeave(false)}
              autoFocus
              className="px-3 py-2 rounded-lg bg-white text-black text-xs font-bold hover:bg-slate-200 transition-colors"
            >
              Stay
            </button>
            <button
              onClick={onExit}
              className="px-3 py-2 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold hover:bg-rose-500/30 transition-colors"
            >
              Leave
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmLeave(true)}
            aria-label="Leave this round"
            title="Leave this round"
            className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
        </div>

        {/* The goal: what earns the level. Points are the game; this is the progress. */}
        {goalLine && (
          <div
            data-testid="mission-goal"
            className="order-5 basis-full flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/10 pt-3"
          >
            {/* On a phone, show the shorter of the two: the sentence for one
                level, the chips for several. */}
            <p
              className={cn(
                "items-center gap-2 text-sm font-semibold text-slate-100",
                goals.length > 1 ? "hidden sm:flex" : "flex",
              )}
            >
              <Target className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>
                <span className="font-black uppercase tracking-[0.14em] text-xs text-amber-300 mr-2">Goal</span>
                {goalLine}
              </span>
            </p>
            <ul
              className={cn("flex-wrap gap-2 sm:ml-auto", goals.length === 1 ? "hidden sm:flex" : "flex")}
              aria-label="Levels in this round"
            >
              {goals.map((g) => (
                <li
                  key={g.level}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold",
                    g.earned
                      ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                      : "border-white/15 bg-white/5 text-slate-200",
                  )}
                >
                  {g.earned ? (
                    <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                  ) : (
                    <span className={cn("w-2 h-2 rounded-full", DIFFICULTY[g.level].dot)} aria-hidden="true" />
                  )}
                  {g.label}:{" "}
                  {g.earned ? (
                    "earned"
                  ) : (
                    <>
                      {/* Short form on a phone, so three levels fit one row */}
                      <span className="sm:hidden" aria-hidden="true">
                        {g.mastered}/{g.needed}
                      </span>
                      <span className="sr-only sm:not-sr-only">
                        {g.mastered} of {g.needed} right
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {/* Wheel and podium share one screen: side by side from tablet width
          while spinning; with a question up, only on a large screen (on a
          smaller one the wheel shrinks above the question instead). */}
      <div
        className={cn(
          "flex-1 grid gap-5 md:gap-6 lg:gap-10 items-start lg:grid-cols-[auto_1fr]",
          !showingQuestion && "md:grid-cols-[auto_1fr]",
        )}
      >
        {/* The wheel. On small screens it shrinks out of the way once a
            question is up, so the question is not pushed below the fold. */}
        <div className={cn("flex flex-col items-center gap-3", !showingQuestion && "md:self-center")}>
          <GameWheel
            rotation={rotation}
            duration={reducedMotion ? 0 : SPIN_SECONDS}
            reducedMotion={reducedMotion}
            onTick={() => audio.playWheelClick()}
            onSpinStart={() => audio.playWheelWhoosh()}
            onLand={() => audio.playWheelLand()}
            className={cn(
              "transition-[width] duration-300",
              // On a large screen the wheel is as big as the window's height
              // allows, so a short laptop screen still shows all of it.
              showingQuestion
                ? "w-28 lg:w-[280px]"
                : "w-52 sm:w-64 md:w-[300px] lg:w-[clamp(260px,calc(100dvh_-_19rem),400px)]",
            )}
          />
          {game.doubleNext && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 text-xs font-bold text-amber-300">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              Double armed: next question is worth 2×
            </p>
          )}
        </div>

        {/* The stage: spin prompt, hazard card, or the question */}
        <div className="min-w-0 flex flex-col gap-4">
          <AnimatePresence mode="wait" initial={false}>
            {(stage === "idle" || stage === "spinning") && (
              <motion.div
                key="spin"
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                className="space-y-5"
              >
                {/* The player stands behind a contestant podium to spin. */}
                <Podium
                  spinning={stage === "spinning"}
                  score={score}
                  action={
                    <button
                      onClick={spin}
                      disabled={stage === "spinning"}
                      ref={focusQuietly}
                      className={cn(
                        "w-full sm:w-auto sm:min-w-[240px] py-4 px-8 rounded-2xl text-xl font-black transition-all",
                        "bg-gradient-to-b from-amber-300 to-amber-500 text-black",
                        "shadow-[0_6px_0_#92400e,0_10px_20px_rgba(0,0,0,0.45)]",
                        "hover:from-amber-200 hover:to-amber-400",
                        "active:translate-y-[4px] active:shadow-[0_2px_0_#92400e,0_4px_10px_rgba(0,0,0,0.45)]",
                        "disabled:cursor-wait disabled:translate-y-[4px] disabled:shadow-[0_2px_0_#92400e]",
                        "focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200",
                      )}
                    >
                      {stage === "spinning" ? "Spinning…" : "SPIN THE WHEEL"}
                    </button>
                  }
                >
                  <h2 className="text-2xl sm:text-3xl font-black text-amber-300 tracking-wide [text-shadow:0_0_12px_rgba(251,191,36,0.45)]">
                    {stage === "spinning"
                      ? "Spinning…"
                      : qIndex === 0 && game.turnsTaken === 0
                        ? "Spin to start"
                        : `Spin for question ${qIndex + 1}`}
                  </h2>
                  <p className="mt-1.5 text-sm text-cyan-100/80">
                    The wheel decides how many points your next question is worth.
                  </p>
                </Podium>

              </motion.div>
            )}

            {stage === "hazard" && segment && (
              <motion.div
                key="hazard"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                className={cn(
                  "rounded-3xl border p-6 sm:p-8 text-center space-y-5 backdrop-blur-sm",
                  segment.kind === "double"
                    ? "border-amber-400/40 bg-[#1c1606]/85"
                    : "border-rose-400/30 bg-[#1f0a10]/85",
                )}
              >
                <div className="flex justify-center">
                  {segment.kind === "double" ? (
                    <Zap className="w-10 h-10 text-amber-300" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-10 h-10 text-rose-300" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-2">
                  <h2 className="text-3xl font-black text-white">{hazardText(segment.kind, setbackLoss, setbackTookDouble).title}</h2>
                  <p className="text-slate-300 max-w-md mx-auto">{hazardText(segment.kind, setbackLoss, setbackTookDouble).body}</p>
                </div>
                <button
                  onClick={proceed}
                  autoFocus
                  className="w-full sm:w-auto sm:min-w-[220px] py-4 px-8 rounded-2xl bg-white text-black text-lg font-black hover:bg-slate-200 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
                >
                  Spin again
                </button>
              </motion.div>
            )}

            {showingQuestion && question && (
              <motion.div
                key={`q-${question.id}`}
                initial={reducedMotion ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                className="space-y-4"
              >
                <div className={cn(CARD, "rounded-3xl p-5 sm:p-7 space-y-5")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-amber-400 text-black text-sm font-black">
                      {segment?.kind === "points" ? `${segment.value} points` : "Question"}
                      {stage !== "feedback" && game.doubleNext ? " ×2" : ""}
                    </span>
                    {questionSkill && (roundSkill || stage === "feedback") ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 bg-white/5 text-xs font-bold text-slate-100">
                        <questionSkill.Icon className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                        <span className="sr-only">Skill: </span>
                        {questionSkill.name}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 bg-white/5 text-xs font-bold text-slate-300">
                        <HelpCircle className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                        Which skill is this?
                      </span>
                    )}
                    {DIFFICULTY[question.difficulty] && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 bg-white/5 text-xs font-bold text-slate-100">
                        <span className={cn("w-2 h-2 rounded-full", DIFFICULTY[question.difficulty].dot)} aria-hidden="true" />
                        <span className="sr-only">Difficulty: </span>
                        {DIFFICULTY[question.difficulty].label}
                      </span>
                    )}
                    <span className={cn(LABEL, "ml-auto")}>
                      {qIndex + 1} / {total}
                    </span>
                  </div>

                  {question.imageUrl && (
                    <img
                      src={question.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full max-h-64 object-contain rounded-2xl border border-white/10 bg-black/40"
                    />
                  )}

                  <h2 className="text-xl sm:text-2xl font-bold leading-snug text-white">{question.question}</h2>

                  <div className="grid gap-3">
                    {(question.options ?? []).map((option, i) => {
                      const isCorrect = stage === "feedback" && reveal?.correctAnswer === option;
                      const isWrongPick = stage === "feedback" && picked === option && !reveal?.correct;
                      return (
                        <button
                          key={option}
                          onClick={() => void answer(option)}
                          disabled={stage !== "question"}
                          className={cn(
                            "flex items-start gap-3 w-full rounded-2xl border p-4 text-left transition-colors",
                            "focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/70",
                            stage === "question" && "border-white/10 bg-white/5 hover:border-amber-400/60 hover:bg-amber-400/5",
                            stage === "checking" &&
                              (picked === option
                                ? "border-amber-400/60 bg-amber-400/10"
                                : "border-white/10 bg-white/5 opacity-50"),
                            stage === "feedback" &&
                              (isCorrect
                                ? "border-emerald-400 bg-emerald-500/15 text-emerald-200"
                                : isWrongPick
                                  ? "border-rose-400 bg-rose-500/15 text-rose-200"
                                  : "border-white/10 bg-white/5 opacity-50"),
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-black",
                              isCorrect
                                ? "bg-emerald-400 text-black"
                                : isWrongPick
                                  ? "bg-rose-400 text-black"
                                  : "bg-white/10 text-slate-300",
                            )}
                            aria-hidden="true"
                          >
                            {isCorrect ? <CheckCircle2 className="w-4 h-4" /> : isWrongPick ? <XCircle className="w-4 h-4" /> : OPTION_KEYS[i]}
                          </span>
                          <span className="font-medium text-white/95">
                            {option}
                            {stage === "feedback" && (
                              <span className="sr-only">
                                {isCorrect ? " — correct answer" : isWrongPick ? " — your answer, incorrect" : ""}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {stage === "checking" && <p className="text-sm text-slate-400">Checking your answer…</p>}
                  {checkError && (
                    <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
                      {checkError === "locked"
                        ? "This question is being played in a live class right now, so its answer is hidden for a few minutes. Try again shortly, or leave this round."
                        : "Couldn't check your answer. Check your connection and pick your answer again."}
                    </p>
                  )}
                </div>

                {stage === "feedback" && reveal && (
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={cn(
                      "rounded-3xl border p-5 sm:p-6 space-y-4",
                      "backdrop-blur-sm",
                      reveal.correct ? "border-emerald-400/40 bg-[#061a12]/85" : "border-rose-400/40 bg-[#1f0a10]/85",
                    )}
                  >
                    <p className={cn("text-xl font-black", reveal.correct ? "text-emerald-300" : "text-rose-300")}>
                      {reveal.correct ? `Correct! +${awarded} points` : "Not quite — no points this time"}
                    </p>
                    {!reveal.correct && game.doubleNext && (
                      <p className="text-sm font-bold text-amber-300">Your Double is still armed for the next question.</p>
                    )}
                    {reveal.explanation && (
                      <div className="space-y-1">
                        <p className={LABEL}>Why</p>
                        <p className="text-slate-100 leading-relaxed">{reveal.explanation}</p>
                      </div>
                    )}
                    {questionSkill && (
                      <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                        <span
                          className="h-10 w-10 shrink-0 rounded-xl border border-white/10 bg-white/5 text-amber-300 flex items-center justify-center"
                          aria-hidden="true"
                        >
                          <questionSkill.Icon className="w-5 h-5" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <p className={LABEL}>Skill you just practiced</p>
                          <p className="font-bold text-white">{questionSkill.name}</p>
                          {questionSkill.info && (
                            <p className="text-sm text-slate-300 leading-snug">{questionSkill.info.bigQuestion}</p>
                          )}
                        </div>
                      </div>
                    )}
                    <StandardsTags question={question} />
                    <button
                      onClick={proceed}
                      autoFocus
                      className={cn(
                        "mt-1 w-full py-4 rounded-2xl text-lg font-black flex items-center justify-center gap-2 transition-colors",
                        "focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50",
                        reveal.correct ? "bg-emerald-400 text-black hover:bg-emerald-300" : "bg-white text-black hover:bg-slate-200",
                      )}
                    >
                      {isLast ? "See your results" : "Spin for the next question"}
                      <ChevronRight className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

                {/* Before the first spin: what this round practises, and how it works */}
                {qIndex === 0 && game.turnsTaken === 0 && stage === "idle" && (
                  <div className="grid gap-4 md:grid-cols-2 w-full text-left">
                    <section className={cn(CARD, "p-5 space-y-4")} aria-labelledby="solo-skill-focus">
                      <h2 id="solo-skill-focus" className="flex items-center gap-2 text-base font-bold text-white">
                        <Target className="w-4 h-4 text-amber-300" aria-hidden="true" />
                        {roundSkill ? "Skill focus" : "Skills in this round"}
                      </h2>
                      {roundSkill?.info ? (
                        <>
                          <div className="space-y-2">
                            <p className={LABEL}>You'll practice</p>
                            <ul className="space-y-1.5">
                              {roundSkill.info.practise.map((line) => (
                                <li key={line} className="flex gap-2 text-sm text-slate-200 leading-snug">
                                  <Check className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" strokeWidth={3} aria-hidden="true" />
                                  {line}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="space-y-2">
                            <p className={cn(LABEL, "flex items-center gap-1.5")}>
                              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" /> Words to know
                            </p>
                            <dl className="space-y-1.5">
                              {roundSkill.info.terms.map((t) => (
                                <div key={t.term} className="text-sm leading-snug">
                                  <dt className="inline font-bold text-white">{t.term}: </dt>
                                  <dd className="inline text-slate-300">{t.meaning}</dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        </>
                      ) : (
                        <>
                          <ul className="space-y-2">
                            {roundSkills.map((skill) => (
                              <li key={skill.id} className="flex items-center gap-2.5 text-sm text-slate-200">
                                <skill.Icon className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
                                <span className="flex-1 font-semibold">{skill.name}</span>
                                <span className="text-xs font-semibold text-slate-400">
                                  {skill.count} question{skill.count === 1 ? "" : "s"}
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="text-sm text-slate-300 leading-snug">
                            Work out which skill each question is about. You'll see it named after you answer.
                          </p>
                        </>
                      )}
                    </section>

                    <section className={cn(CARD, "p-5 space-y-4")} aria-labelledby="solo-how-it-works">
                      <h2 id="solo-how-it-works" className="flex items-center gap-2 text-base font-bold text-white">
                        <ListChecks className="w-4 h-4 text-amber-300" aria-hidden="true" />
                        How this round works
                      </h2>
                      <ul className="space-y-2.5 text-sm text-slate-300 leading-snug">
                        <li>
                          <strong className="text-white">A number</strong> is what your question is worth.
                        </li>
                        <li>
                          <strong className="text-amber-300">Double</strong> makes your next question worth twice as much.
                        </li>
                        <li>
                          <strong className="text-white">Setback</strong> costs {BANKRUPT_PENALTY} points.{" "}
                          <strong className="text-rose-300">Lose a Turn</strong> means spin again.
                        </li>
                        <li>You always get to try every question. Take your time; there is no clock.</li>
                        <li>After each answer you'll see why it's right, so a miss still teaches you something.</li>
                      </ul>
                    </section>
                  </div>
                )}
    </div>
  );
}

/** What a hazard means in solo play, in the learner's terms. */
function hazardText(
  kind: string,
  setbackLoss: number,
  tookDouble: boolean,
): { title: string; body: string } {
  if (kind === "double") {
    return { title: "Double!", body: "Your next question is worth twice the points. Spin again to see how many." };
  }
  if (kind === "bankrupt") {
    const alsoDouble = tookDouble ? " It also cancelled your Double." : "";
    return setbackLoss > 0
      ? {
          title: `Setback: −${setbackLoss} points`,
          body: `Bad luck, not a wrong answer. You can win them back on the next question.${alsoDouble}`,
        }
      : {
          title: "Setback",
          body: `It would have cost you points, but you had none to lose.${alsoDouble || " Lucky timing."}`,
        };
  }
  return { title: "Lose a Turn", body: "No question on this spin. Nothing lost; spin again." };
}

/** Standards alignment for the question just answered: student, then workforce. */
function StandardsTags({ question }: { question: Question }) {
  const tags = learnerStandardTags(question);
  if (tags.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className={LABEL} id="solo-standards-label">Standards this covers</p>
      <ul className="flex flex-wrap gap-2" aria-labelledby="solo-standards-label">
        {tags.map((tag) => (
          <li
            key={tag.label}
            title={tag.title}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs font-semibold",
              tag.anchor === "student"
                ? "border-sky-400/30 bg-sky-400/10 text-sky-200"
                : "border-white/15 bg-white/5 text-slate-300",
            )}
          >
            {tag.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
