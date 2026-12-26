import { describe, it, expect } from "vitest";
import {
  WHEEL,
  TEAM_PRESETS,
  MIN_TEAMS,
  MAX_TEAMS,
  BANKRUPT_PENALTY,
  DEFAULT_ROUNDS,
  SOLO_PLAYER_ID,
  SOLO_WHEEL,
  SOLO_SETBACK_PENALTY,
  applySoloSpin,
  createSoloGameShowState,
  soloContinue,
  isGameOver,
  roundInfo,
  winningTeams,
  createTeams,
  createGameShowState,
  assignTeam,
  spinWheel,
  applySpin,
  applyAnswer,
  nextTurn,
  rankedTeams,
  activeTeam,
  type WheelSegment,
} from "../src/lib/gameshow";

const seg = (id: string): WheelSegment => WHEEL.find((s) => s.id === id)!;

describe("the wheel", () => {
  it("has a segment of every kind", () => {
    const kinds = new Set(WHEEL.map((s) => s.kind));
    expect(kinds).toEqual(new Set(["points", "double", "lose_turn", "bankrupt"]));
  });

  it("uses unique segment ids", () => {
    expect(new Set(WHEEL.map((s) => s.id)).size).toBe(WHEEL.length);
  });

  it("is mostly point segments so most spins ask a question", () => {
    const points = WHEEL.filter((s) => s.kind === "points").length;
    expect(points / WHEEL.length).toBeGreaterThan(0.6);
  });

  it("gives every point segment a positive value and hazards zero", () => {
    for (const s of WHEEL) {
      if (s.kind === "points") expect(s.value).toBeGreaterThan(0);
      else expect(s.value).toBe(0);
    }
  });
});

describe("spinWheel", () => {
  it("returns the first segment for rng 0 and the last for rng approaching 1", () => {
    expect(spinWheel(() => 0)).toEqual(WHEEL[0]);
    expect(spinWheel(() => 0.9999)).toEqual(WHEEL[WHEEL.length - 1]);
  });

  it("never returns undefined, even if rng returns exactly 1", () => {
    expect(spinWheel(() => 1)).toBeDefined();
  });

  it("can reach every segment", () => {
    const seen = new Set<string>();
    for (let i = 0; i < WHEEL.length; i++) {
      seen.add(spinWheel(() => i / WHEEL.length).id);
    }
    expect(seen.size).toBe(WHEEL.length);
  });
});

describe("teams", () => {
  it("creates the requested number of teams", () => {
    expect(createTeams(3)).toHaveLength(3);
  });

  it("clamps to the supported range", () => {
    expect(createTeams(1)).toHaveLength(MIN_TEAMS);
    expect(createTeams(99)).toHaveLength(MAX_TEAMS);
    expect(createTeams(0)).toHaveLength(MIN_TEAMS);
  });

  it("starts every team on zero", () => {
    expect(createTeams(4).every((t) => t.score === 0)).toBe(true);
  });

  it("gives teams distinct names and colours", () => {
    const teams = createTeams(MAX_TEAMS);
    expect(new Set(teams.map((t) => t.name)).size).toBe(MAX_TEAMS);
    expect(new Set(teams.map((t) => t.color)).size).toBe(MAX_TEAMS);
  });
});

describe("assignTeam", () => {
  it("fills the smallest team so sides stay balanced", () => {
    const teams = createTeams(2);
    expect(assignTeam(teams, { blue: 3, red: 1 })).toBe("red");
  });

  it("picks the first team when all are equal", () => {
    const teams = createTeams(3);
    expect(assignTeam(teams, { blue: 2, red: 2, green: 2 })).toBe("blue");
  });

  it("treats a missing count as zero", () => {
    const teams = createTeams(2);
    expect(assignTeam(teams, { blue: 4 })).toBe("red");
  });

  it("balances a sequence of joins evenly", () => {
    const teams = createTeams(2);
    const sizes: Record<string, number> = {};
    for (let i = 0; i < 6; i++) {
      const id = assignTeam(teams, sizes);
      sizes[id] = (sizes[id] ?? 0) + 1;
    }
    expect(sizes).toEqual({ blue: 3, red: 3 });
  });
});

describe("applySpin", () => {
  it("puts a question in play for a points segment", () => {
    const s = applySpin(createGameShowState(2), seg("p600"), "q1");
    expect(s.phase).toBe("question");
    expect(s.questionId).toBe("q1");
    expect(s.spin?.value).toBe(600);
  });

  it("resolves Lose a Turn immediately with no question", () => {
    const s = applySpin(createGameShowState(2), seg("lose1"), "q1");
    expect(s.phase).toBe("resolved");
    expect(s.questionId).toBeNull();
    expect(s.lastOutcome).toMatch(/lost a turn/i);
  });

  // Softened deliberately: a wipe ends a team's engagement for the rest of the
  // period on one unlucky spin, which is the opposite of what the mode is for.
  it("deducts a fixed penalty on Setback rather than wiping the score", () => {
    let s = createGameShowState(2);
    s = { ...s, teams: s.teams.map((t, i) => (i === 0 ? { ...t, score: 2500 } : t)) };
    s = applySpin(s, seg("bankrupt1"), "q1");
    expect(s.teams[0].score).toBe(2500 - BANKRUPT_PENALTY);
    expect(s.phase).toBe("resolved");
    expect(s.lastOutcome).toMatch(/setback/i);
  });

  it("floors the score at zero instead of going negative", () => {
    let s = createGameShowState(2);
    s = { ...s, teams: s.teams.map((t, i) => (i === 0 ? { ...t, score: 100 } : t)) };
    s = applySpin(s, seg("bankrupt1"), null);
    expect(s.teams[0].score).toBe(0);
    // The announced figure must be what was actually lost, not the full penalty.
    expect(s.lastOutcome).toMatch(/lost 100 points/i);
  });

  it("handles a Setback on a team with nothing to lose", () => {
    let s = createGameShowState(2);
    s = applySpin(s, seg("bankrupt1"), null);
    expect(s.teams[0].score).toBe(0);
    expect(s.lastOutcome).toMatch(/no points to lose/i);
  });

  it("only penalizes the active team", () => {
    let s = createGameShowState(2);
    s = { ...s, teams: s.teams.map((t) => ({ ...t, score: 900 })) };
    s = applySpin(s, seg("bankrupt1"), null);
    expect(s.teams[0].score).toBe(900 - BANKRUPT_PENALTY);
    expect(s.teams[1].score).toBe(900);
  });

  it("arms the double for the next question", () => {
    const s = applySpin(createGameShowState(2), seg("double1"), null);
    expect(s.doubleNext).toBe(true);
    expect(s.phase).toBe("resolved");
  });
});

describe("applyAnswer", () => {
  it("awards the segment value on a correct answer", () => {
    let s = applySpin(createGameShowState(2), seg("p800"), "q1");
    s = applyAnswer(s, true);
    expect(s.teams[0].score).toBe(800);
    expect(s.phase).toBe("resolved");
  });

  it("awards nothing on a wrong answer", () => {
    let s = applySpin(createGameShowState(2), seg("p800"), "q1");
    s = applyAnswer(s, false);
    expect(s.teams[0].score).toBe(0);
    expect(s.lastOutcome).toMatch(/missed/i);
  });

  it("doubles the award when the double is armed", () => {
    let s = applySpin(createGameShowState(2), seg("double1"), null);
    s = nextTurn(s); // double carries to this team's next spin
    s = { ...s, turnIndex: 0, doubleNext: true };
    s = applySpin(s, seg("p500"), "q1");
    s = applyAnswer(s, true);
    expect(s.teams[0].score).toBe(1000);
    expect(s.doubleNext).toBe(false); // consumed
  });

  it("keeps the double armed if the doubled question is missed", () => {
    let s = { ...createGameShowState(2), doubleNext: true };
    s = applySpin(s, seg("p500"), "q1");
    s = applyAnswer(s, false);
    expect(s.doubleNext).toBe(true);
  });

  it("ignores an answer when no question is in play", () => {
    const s = createGameShowState(2);
    expect(applyAnswer(s, true)).toEqual(s);
  });
});

describe("nextTurn", () => {
  it("cycles through teams and wraps around", () => {
    let s = createGameShowState(3);
    expect(activeTeam(s)!.id).toBe("blue");
    s = nextTurn(s);
    expect(activeTeam(s)!.id).toBe("red");
    s = nextTurn(s);
    expect(activeTeam(s)!.id).toBe("green");
    s = nextTurn(s);
    expect(activeTeam(s)!.id).toBe("blue");
  });

  it("clears per-turn state and counts the turn", () => {
    let s = applySpin(createGameShowState(2), seg("p400"), "q1");
    s = applyAnswer(s, true);
    s = nextTurn(s);
    expect(s).toMatchObject({ phase: "idle", spin: null, questionId: null, lastOutcome: null, turnsTaken: 1 });
  });

  it("preserves scores across turns", () => {
    let s = applySpin(createGameShowState(2), seg("p400"), "q1");
    s = applyAnswer(s, true);
    s = nextTurn(s);
    expect(s.teams[0].score).toBe(400);
  });
});

describe("rankedTeams", () => {
  it("sorts by score descending", () => {
    const s = createGameShowState(3);
    s.teams[0].score = 100;
    s.teams[1].score = 900;
    s.teams[2].score = 500;
    expect(rankedTeams(s).map((t) => t.score)).toEqual([900, 500, 100]);
  });

  it("breaks ties by name for a stable board", () => {
    const s = createGameShowState(2);
    expect(rankedTeams(s).map((t) => t.name)).toEqual(
      [...s.teams].map((t) => t.name).sort((a, b) => a.localeCompare(b)),
    );
  });

  it("does not mutate the original team order", () => {
    const s = createGameShowState(3);
    s.teams[2].score = 999;
    const before = s.teams.map((t) => t.id);
    rankedTeams(s);
    expect(s.teams.map((t) => t.id)).toEqual(before);
  });
});

describe("a full round", () => {
  it("plays two teams through spins, hazards and scoring", () => {
    let s = createGameShowState(2);

    // Blue spins 600 and gets it right.
    s = applySpin(s, seg("p600"), "q1");
    s = applyAnswer(s, true);
    expect(s.teams[0].score).toBe(600);
    s = nextTurn(s);

    // Red hits Lose a Turn.
    s = applySpin(s, seg("lose1"), null);
    expect(s.teams[1].score).toBe(0);
    s = nextTurn(s);

    // Blue hits a Setback: docked 400 of the 600, not wiped out.
    s = applySpin(s, seg("bankrupt1"), null);
    expect(s.teams[0].score).toBe(600 - BANKRUPT_PENALTY);
    s = nextTurn(s);

    // Red spins 1000 and wins it.
    s = applySpin(s, seg("p1000"), "q2");
    s = applyAnswer(s, true);
    expect(s.teams[1].score).toBe(1000);

    expect(rankedTeams(s)[0].id).toBe("red");
    expect(s.turnsTaken).toBe(3);
  });
});

describe("end of game", () => {
  /** Play `n` complete turns, scoring `points` for the team on each one. */
  const playTurns = (s0: any, n: number, points = 0) => {
    let s = s0;
    for (let i = 0; i < n; i++) {
      if (points > 0) {
        s = applySpin(s, WHEEL.find((w) => w.value === points)!, "q1");
        s = applyAnswer(s, true);
      }
      s = nextTurn(s);
    }
    return s;
  };

  it("runs a whole number of rounds so every team gets equal turns", () => {
    for (const teams of [2, 3, 4]) {
      const s = createGameShowState(teams);
      expect(s.turnLimit).toBe(teams * DEFAULT_ROUNDS);
      expect(s.turnLimit % teams).toBe(0);
    }
  });

  it("accepts a custom round count", () => {
    expect(createGameShowState(4, 2).turnLimit).toBe(8);
    expect(createGameShowState(2, 5).turnLimit).toBe(10);
  });

  it("falls back to the default for a nonsense round count", () => {
    expect(createGameShowState(2, 0).turnLimit).toBe(2 * DEFAULT_ROUNDS);
    expect(createGameShowState(2, -3).turnLimit).toBe(2 * 1);
  });

  it("is not over before the last turn", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS - 1);
    expect(isGameOver(s)).toBe(false);
    expect(s.phase).toBe("idle");
  });

  it("ends exactly on the final turn", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS);
    expect(isGameOver(s)).toBe(true);
    expect(s.phase).toBe("final");
  });

  it("gives every team the same number of turns", () => {
    // Count how often each team is the active one across a whole game.
    let s = createGameShowState(3);
    const turns: Record<string, number> = {};
    while (!isGameOver(s)) {
      turns[s.teams[s.turnIndex].id] = (turns[s.teams[s.turnIndex].id] ?? 0) + 1;
      s = nextTurn(s);
    }
    expect(new Set(Object.values(turns)).size).toBe(1);
    expect(Object.values(turns)[0]).toBe(DEFAULT_ROUNDS);
  });

  it("refuses to spin once the game is over", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS);
    const after = applySpin(s, seg("p800"), "q9");
    expect(after).toEqual(s);
  });

  it("ignores further turn advances once over", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS);
    expect(nextTurn(s)).toEqual(s);
  });

  it("does not advance the turn pointer onto a team that never played", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS);
    // The pointer rests on whoever took the last turn, not the next team up.
    expect(s.turnIndex).toBe(1);
  });

  it("reports the round as it progresses", () => {
    let s = createGameShowState(2);
    expect(roundInfo(s)).toEqual({ round: 1, rounds: DEFAULT_ROUNDS });
    s = playTurns(s, 2);
    expect(roundInfo(s)).toEqual({ round: 2, rounds: DEFAULT_ROUNDS });
    s = playTurns(s, 2);
    expect(roundInfo(s)).toEqual({ round: 3, rounds: DEFAULT_ROUNDS });
  });

  it("never reports a round past the last one", () => {
    const s = playTurns(createGameShowState(2), 2 * DEFAULT_ROUNDS);
    expect(roundInfo(s).round).toBe(DEFAULT_ROUNDS);
  });
});

describe("winningTeams", () => {
  it("names the single top scorer", () => {
    const s = createGameShowState(3);
    const scored = { ...s, teams: s.teams.map((t, i) => ({ ...t, score: [100, 900, 400][i] })) };
    expect(winningTeams(scored).map((t) => t.id)).toEqual(["red"]);
  });

  it("returns every team in a tie rather than picking one", () => {
    const s = createGameShowState(3);
    const tied = { ...s, teams: s.teams.map((t, i) => ({ ...t, score: [700, 700, 200][i] })) };
    const w = winningTeams(tied);
    expect(w).toHaveLength(2);
    expect(w.map((t) => t.id).sort()).toEqual(["blue", "red"]);
  });

  // A game where nobody scored has no winner — better than crowning a team
  // on zero in front of the class.
  it("has no winner when nobody scored", () => {
    expect(winningTeams(createGameShowState(4))).toEqual([]);
  });

  it("has no winner when every score is zero after setbacks", () => {
    const s = createGameShowState(2);
    expect(winningTeams({ ...s, teams: s.teams.map((t) => ({ ...t, score: 0 })) })).toEqual([]);
  });
});

// Solo practice is the same game with one player. What must hold: the same
// scoring as the class game, and hazards never cost the learner a question.
describe("solo play", () => {
  it("starts with one player, no score, ready to spin", () => {
    const s = createSoloGameShowState();
    expect(s.teams).toHaveLength(1);
    expect(s.teams[0]).toMatchObject({ id: SOLO_PLAYER_ID, score: 0 });
    expect(s.phase).toBe("idle");
    expect(activeTeam(s)?.id).toBe(SOLO_PLAYER_ID);
  });

  it("scores a correct answer at the value the wheel landed on", () => {
    let s = applySpin(createSoloGameShowState(), seg("p700"), "q1");
    expect(s.phase).toBe("question");
    s = applyAnswer(s, true);
    expect(s.teams[0].score).toBe(700);
  });

  it("doubles the next question after landing on Double", () => {
    let s = applySpin(createSoloGameShowState(), seg("double1"), null);
    s = soloContinue(s, 3);
    s = applySpin(s, seg("p500"), "q1");
    s = applyAnswer(s, true);
    expect(s.teams[0].score).toBe(1000);
    expect(s.doubleNext).toBe(false);
  });

  it("keeps the Double armed after a wrong answer", () => {
    let s = applySpin(createSoloGameShowState(), seg("double1"), null);
    s = soloContinue(s, 3);
    s = applyAnswer(applySpin(s, seg("p500"), "q1"), false);
    expect(s.teams[0].score).toBe(0);
    expect(s.doubleNext).toBe(true);
  });

  it("takes the Setback penalty, never below zero", () => {
    let s = applyAnswer(applySpin(createSoloGameShowState(), seg("p1000"), "q1"), true);
    s = soloContinue(s, 2);
    s = applySpin(s, seg("bankrupt1"), null);
    expect(s.teams[0].score).toBe(1000 - BANKRUPT_PENALTY);

    const broke = applySpin(createSoloGameShowState(), seg("bankrupt1"), null);
    expect(broke.teams[0].score).toBe(0);
  });

  it("goes back to idle after a hazard while questions remain", () => {
    for (const hazard of ["lose1", "double1", "bankrupt1"]) {
      const s = soloContinue(applySpin(createSoloGameShowState(), seg(hazard), null), 3);
      expect(s.phase).toBe("idle");
      expect(s.spin).toBeNull();
    }
  });

  // The learner must get to attempt every question whatever the wheel does.
  it("never ends the game on a hazard while questions remain", () => {
    let s = createSoloGameShowState();
    for (let i = 0; i < 50; i++) {
      s = soloContinue(applySpin(s, seg("lose1"), null), 1);
      expect(s.phase).toBe("idle");
    }
  });

  it("finishes once the last question has been answered", () => {
    let s = applyAnswer(applySpin(createSoloGameShowState(), seg("p300"), "q1"), true);
    s = soloContinue(s, 0);
    expect(s.phase).toBe("final");
    expect(isGameOver(s)).toBe(true);
    expect(s.teams[0].score).toBe(300);
  });

  it("does not skip past a question that is waiting for an answer", () => {
    const asking = applySpin(createSoloGameShowState(), seg("p300"), "q1");
    expect(soloContinue(asking, 2)).toEqual(asking);
  });

  it("stays finished once finished", () => {
    let s = applyAnswer(applySpin(createSoloGameShowState(), seg("p300"), "q1"), true);
    s = soloContinue(s, 0);
    expect(soloContinue(s, 5)).toEqual(s);
    expect(applySpin(s, seg("p900"), "q2")).toEqual(s);
  });
});

// The solo wheel: a Hint where the class wheel has "Lose a Turn", and a
// Setback that cannot undo a learner's right answers.
describe("solo wheel", () => {
  const solo = (id: string) => SOLO_WHEEL.find((s) => s.id === id)!;

  it("is the class wheel with the Lose a Turn segment turned into a Hint", () => {
    expect(SOLO_WHEEL).toHaveLength(WHEEL.length);
    expect(SOLO_WHEEL.some((s) => s.kind === "lose_turn")).toBe(false);
    SOLO_WHEEL.forEach((s, i) => {
      if (WHEEL[i].kind === "lose_turn") expect(s).toMatchObject({ kind: "hint", label: "Hint", value: 0 });
      else expect(s).toEqual(WHEEL[i]);
    });
    // The class wheel is untouched.
    expect(WHEEL.some((s) => s.kind === "hint")).toBe(false);
  });

  it("spins the wheel it is given", () => {
    const hintIndex = SOLO_WHEEL.findIndex((s) => s.kind === "hint");
    const rng = () => (hintIndex + 0.5) / SOLO_WHEEL.length;
    expect(spinWheel(rng, SOLO_WHEEL).kind).toBe("hint");
    expect(spinWheel(rng).kind).toBe("lose_turn");
  });

  it("treats a Hint as a spin with no question and no change to the score", () => {
    let s = applyAnswer(applySoloSpin(createSoloGameShowState(), solo("p700"), "q1"), true);
    s = applySoloSpin(soloContinue(s, 2), solo("hint1"), null);
    expect(s.phase).toBe("resolved");
    expect(s.questionId).toBeNull();
    expect(s.teams[0].score).toBe(700);
  });

  it("costs less for a Setback than the class game, and never goes below zero", () => {
    expect(SOLO_SETBACK_PENALTY).toBeLessThan(BANKRUPT_PENALTY);
    let s = applyAnswer(applySoloSpin(createSoloGameShowState(), solo("p700"), "q1"), true);
    s = applySoloSpin(soloContinue(s, 2), solo("bankrupt1"), null);
    expect(s.teams[0].score).toBe(700 - SOLO_SETBACK_PENALTY);
    expect(s.phase).toBe("resolved");

    const empty = applySoloSpin(createSoloGameShowState(), solo("bankrupt1"), null);
    expect(empty.teams[0].score).toBe(0);
  });

  it("leaves an armed Double alone on a Setback", () => {
    let s = applySoloSpin(createSoloGameShowState(), solo("double1"), null);
    s = applySoloSpin(soloContinue(s, 3), solo("bankrupt1"), null);
    expect(s.doubleNext).toBe(true);
    s = applySoloSpin(soloContinue(s, 3), solo("p500"), "q1");
    expect(applyAnswer(s, true).teams[0].score).toBe(1000);
  });

  it("scores points and Double exactly as the class game does", () => {
    const state = createSoloGameShowState();
    expect(applySoloSpin(state, solo("p400"), "q1")).toEqual(applySpin(state, solo("p400"), "q1"));
    expect(applySoloSpin(state, solo("double1"), null)).toEqual(applySpin(state, solo("double1"), null));
  });
});
