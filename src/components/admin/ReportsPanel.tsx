import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Download, RotateCcw, Sparkles } from "lucide-react";
import { cn } from "../../lib/utils";
import { api } from "../../lib/api";
import { studentsToCsv, csvFilename } from "../../lib/csv";
import { standardsCoverage } from "../../lib/standards";
import { levelRows, sessionLabel, soonestExpiry, timeLeftLabel, type ReportSession } from "../../lib/reports";
import type { Metrics } from "../../lib/metrics";
import type { Question } from "../../constants";
import { CONCEPTS } from "../SoloMap";

/** What /api/metrics returns: the numbers, plus whether AI suggestions are set up. */
type ReportMetrics = Metrics & { aiConfigured?: boolean };

interface Suggestion {
  title: string;
  description: string;
}

type AiState =
  | { status: "loading" }
  | { status: "ready"; suggestions: Suggestion[] }
  | { status: "error"; message: string };

interface ReportsPanelProps {
  /** The question bank, for the standards coverage at the foot of the page. */
  questions: Question[];
  /** The sessions on record, from the console's own list. */
  sessions: ReportSession[];
  /** Fetch that list again now, so the picker matches fresh numbers. */
  onRefreshSessions?: () => void;
  /** Open on this session instead of all of them. */
  initialSession?: string | null;
}

const CARD = "p-6 bg-white border border-slate-200 rounded-3xl shadow-sm";
const EYEBROW = "text-[11px] font-bold text-slate-500 uppercase tracking-wider";
const TWO_HOURS = 2 * 60 * 60 * 1000;

const conceptName = (id: string) =>
  CONCEPTS.find((c) => c.id === id)?.name ?? String(id).replace(/_/g, " ");

/** Class results for the instructor: one session or all of them. */
export function ReportsPanel({ questions, sessions, onRefreshSessions, initialSession }: ReportsPanelProps) {
  // "all", or one session's code.
  const [selected, setSelected] = useState(initialSession || "all");
  // The numbers on screen, and which selection they belong to.
  const [report, setReport] = useState<{ key: string; data: ReportMetrics } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  // AI suggestions are slow and rate-limited, so they are kept per selection.
  const [ai, setAi] = useState<Record<string, AiState>>({});
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(0);

  const load = useCallback(async (key: string) => {
    const id = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const data: ReportMetrics = await api.getMetrics(key === "all" ? undefined : key);
      if (latest.current !== id) return;
      setReport({ key, data });
      setUpdatedAt(Date.now());
    } catch (e) {
      if (latest.current !== id) return;
      if ((e as { status?: number }).status === 404 && key !== "all") {
        // Deleted or expired while this page was open.
        setNotice(`Session ${key} is no longer on record. Showing all sessions.`);
        setSelected("all");
        onRefreshSessions?.();
      } else {
        setError(`Couldn't load the results. ${(e as Error).message}`);
      }
    } finally {
      if (latest.current === id) setLoading(false);
    }
  }, []);

  // Fresh numbers when the tab opens and whenever the selection changes.
  useEffect(() => {
    void load(selected);
  }, [selected, load]);

  // Keep the "deleted in ..." line current.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const data = report?.key === selected ? report.data : null;
  const answered = data?.totalQuestionsAttempted ?? 0;
  const aiState = ai[selected];

  const askAi = useCallback(async (key: string) => {
    setAi((prev) => ({ ...prev, [key]: { status: "loading" } }));
    try {
      const res = await api.analyzeMetrics(key === "all" ? undefined : key);
      setAi((prev) => ({ ...prev, [key]: { status: "ready", suggestions: res.suggestions ?? [] } }));
    } catch (e) {
      setAi((prev) => ({ ...prev, [key]: { status: "error", message: (e as Error).message } }));
    }
  }, []);

  // Ask once per selection, and only when it is set up and there is
  // something to advise on.
  useEffect(() => {
    if (!data?.aiConfigured || answered === 0 || aiState) return;
    void askAi(selected);
  }, [data, answered, aiState, selected, askAi]);

  const refresh = () => {
    setNotice("");
    setAi((prev) => {
      const { [selected]: _dropped, ...rest } = prev;
      return rest;
    });
    onRefreshSessions?.();
    void load(selected);
  };

  const downloadCsv = () => {
    if (!data?.students?.length) return;
    const csv = studentsToCsv(data.students);
    // A BOM first, so Excel opens UTF-8 names (accents etc.) correctly.
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFilename(new Date(), selected === "all" ? undefined : selected);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const expiry = soonestExpiry(sessions, selected, now);
  const urgent = !!expiry && expiry.msLeft < TWO_HOURS && (data?.totalStudents ?? 0) > 0;
  const students = data?.students ?? [];
  const levels = levelRows(data?.skillBreakdown);
  const showSessionChip = selected === "all" && new Set(students.map((s) => s.session)).size > 1;

  return (
    <div className="space-y-5" data-testid="reports-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">Reports</h3>
          <p className="text-sm text-slate-500 mt-1">How your classes did, and where to reteach.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-slate-500 mr-1" aria-live="polite">
            {loading
              ? "Updating…"
              : updatedAt
                ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                : ""}
          </p>
          <button
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-xl text-sm disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> Refresh
          </button>
          <button
            onClick={downloadCsv}
            disabled={!students.length}
            data-testid="download-csv"
            title="Save these results as a CSV file for your gradebook"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Download CSV
          </button>
        </div>
      </div>

      {/* Which class, and how long its results have left. */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <span className="whitespace-nowrap">Show</span>
          <select
            value={selected}
            onChange={(e) => {
              setNotice("");
              setSelected(e.target.value);
            }}
            data-testid="report-session"
            className="min-w-0 max-w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            <option value="all">
              All sessions{sessions.length ? ` (${sessions.length})` : ""}
            </option>
            {/* A session that has just ended may not be in the list yet. */}
            {selected !== "all" && !sessions.some((s) => s.code === selected) && (
              <option value={selected}>Session {selected}</option>
            )}
            {sessions.map((s) => (
              <option key={s.code} value={s.code}>
                {sessionLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <p
          data-testid="report-expiry"
          className={cn(
            "flex-1 flex items-start gap-2 text-sm rounded-xl px-3 py-2 border",
            urgent ? "bg-amber-50 border-amber-200 text-amber-900 font-semibold" : "bg-slate-50 border-slate-200 text-slate-600",
          )}
        >
          <Clock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {!expiry
              ? "Results delete themselves 24 hours after a session starts."
              : selected === "all"
                ? sessions.length > 1
                  ? `Results delete themselves 24 hours after a session starts. Next to go: ${expiry.code}, in ${timeLeftLabel(expiry.msLeft)}.`
                  : `These results are deleted in ${timeLeftLabel(expiry.msLeft)}.`
                : `This session's results are deleted in ${timeLeftLabel(expiry.msLeft)}.`}{" "}
            Download the CSV to keep them.
          </span>
        </p>
      </div>

      <p aria-live="polite" className="text-sm font-medium text-slate-600 empty:hidden">{notice}</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {error}
        </p>
      )}

      {!data ? (
        !error && <div className="p-12 text-center text-slate-500">Loading results…</div>
      ) : data.totalStudents === 0 ? (
        <div
          data-testid="reports-empty"
          className="p-10 text-center rounded-3xl border border-dashed border-slate-300 bg-white"
        >
          <p className="text-lg font-bold text-slate-700">No results yet</p>
          <p className="text-sm text-slate-500 mt-1">
            {selected === "all"
              ? "Start a session from the Host tab. Results appear here as students answer."
              : "No students have joined this session yet."}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Tile label="Students" value={data.totalStudents} tone="text-blue-600" />
            <Tile label="Average score" value={data.averageScore} tone="text-emerald-600" note="points" />
            <Tile label="Questions answered" value={answered} tone="text-indigo-600" />
            <Tile
              label="Answers right"
              value={answered ? `${data.accuracy}%` : "–"}
              tone="text-amber-600"
              note={answered ? `${data.totalCorrect} of ${answered}` : "None answered yet"}
            />
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <section className={cn(CARD, "space-y-4")} aria-labelledby="report-levels">
              <h4 id="report-levels" className="text-lg font-bold text-slate-800">Answers right by level</h4>
              {levels.length === 0 ? (
                <p className="text-sm text-slate-500">No questions answered yet.</p>
              ) : (
                <ul className="space-y-4">
                  {levels.map((l) => (
                    <li key={l.level} data-testid={`report-level-${l.level}`}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-bold text-slate-800">{l.label}</span>
                        <span className="text-slate-600">
                          {l.correct} of {l.attempted} · <span className="font-bold text-slate-900">{l.percent}%</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full bg-blue-600" style={{ width: `${l.percent}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={cn(CARD, "space-y-4")} aria-labelledby="report-ai" data-testid="report-ai">
              <div>
                <h4 id="report-ai" className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600" aria-hidden="true" /> Teaching suggestions
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Written by AI (Google Gemini) from class totals and the most-missed questions. No student
                  names are sent.
                </p>
              </div>
              {!data.aiConfigured ? (
                <p className="text-sm text-slate-600">
                  Not set up on this site. Whoever manages the site can turn it on by adding a Gemini API key.
                </p>
              ) : answered === 0 ? (
                <p className="text-sm text-slate-600">Suggestions appear once students have answered questions.</p>
              ) : !aiState || aiState.status === "loading" ? (
                <p className="text-sm text-slate-500" aria-live="polite">Working on suggestions…</p>
              ) : aiState.status === "error" ? (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-rose-700">Couldn't get suggestions. {aiState.message}</p>
                  <button
                    onClick={() => void askAi(selected)}
                    className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-xl text-sm"
                  >
                    Try again
                  </button>
                </div>
              ) : aiState.suggestions.length === 0 ? (
                <p className="text-sm text-slate-600">No suggestions came back this time.</p>
              ) : (
                <ul className="space-y-3">
                  {aiState.suggestions.map((s, i) => (
                    <li key={i} className="p-4 bg-blue-50 border border-blue-100 rounded-xl">
                      <p className="font-bold text-blue-900 mb-1">{s.title}</p>
                      <p className="text-sm text-blue-800">{s.description}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className={cn(CARD, "space-y-4")} aria-labelledby="report-missed">
            <div>
              <h4 id="report-missed" className="text-lg font-bold text-slate-800">Most missed questions</h4>
              <p className="text-sm text-slate-500">Where the class struggled most. Start reteaching here.</p>
            </div>
            {data.questionStats?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={cn("text-left border-b border-slate-200", EYEBROW)}>
                      <th scope="col" className="py-2 pr-4">Question</th>
                      <th scope="col" className="py-2 px-4 whitespace-nowrap">Skill</th>
                      <th scope="col" className="py-2 px-4 text-right whitespace-nowrap">Right</th>
                      <th scope="col" className="py-2 pl-4 text-right whitespace-nowrap">Missed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.questionStats.map((q) => (
                      <tr key={q.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4 text-slate-800 max-w-md">{q.question}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                            {conceptName(q.concept)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                          {q.correct} of {q.attempted}
                        </td>
                        <td className="py-3 pl-4 text-right whitespace-nowrap">
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              q.percentMissed >= 50
                                ? "text-rose-600"
                                : q.percentMissed >= 25
                                  ? "text-amber-600"
                                  : "text-emerald-600",
                            )}
                          >
                            {q.percentMissed}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-slate-500 text-sm">No questions answered yet.</p>
            )}
          </section>

          <section className={cn(CARD, "space-y-4")} aria-labelledby="report-students">
            <h4 id="report-students" className="text-lg font-bold text-slate-800">
              Students <span className="text-slate-400 font-semibold">({students.length})</span>
            </h4>
            <ul className="grid gap-4">
              {students.map((s) => (
                <li
                  key={`${s.session ?? ""}:${s.uid}`}
                  className="p-4 bg-slate-50 rounded-2xl flex flex-col md:flex-row gap-6 border border-slate-200"
                >
                  <div className="w-full md:w-1/3 space-y-2">
                    <p className="text-sm font-bold text-slate-800 break-words">
                      {s.name}
                      {showSessionChip && s.session && (
                        <span className="ml-2 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-mono font-semibold text-slate-500">
                          {s.session}
                        </span>
                      )}
                    </p>
                    <dl className="flex flex-wrap gap-x-5 gap-y-2">
                      <Fact label="Score" value={s.score} tone="text-blue-600" />
                      <Fact label="Answers right" value={s.attempted ? `${s.correct} of ${s.attempted}` : "–"} />
                      <Fact label="Time" value={`${s.completionTime}s`} />
                    </dl>
                  </div>
                  <div className="w-full md:w-2/3 min-w-0">
                    <p className={cn(EYEBROW, "mb-2")}>Missed ({s.wrongQuestions.length})</p>
                    {s.wrongQuestions.length > 0 ? (
                      <ul className="list-disc list-inside text-sm text-slate-600 space-y-1">
                        {s.wrongQuestions.map((wq, idx) => (
                          <li key={idx} className="truncate" title={wq}>{wq}</li>
                        ))}
                      </ul>
                    ) : s.attempted > 0 ? (
                      <p className="text-sm text-emerald-700 font-bold">Every answer right</p>
                    ) : (
                      <p className="text-sm text-slate-500">No questions answered.</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <StandardsCoverage questions={questions} />
    </div>
  );
}

function Tile({ label, value, tone, note }: { label: string; value: string | number; tone: string; note?: string }) {
  return (
    <div className={CARD}>
      <p className="text-xs font-bold text-slate-500 uppercase">{label}</p>
      <p className={cn("text-3xl font-bold mt-2", tone)}>{value}</p>
      {note && <p className="text-xs text-slate-500 mt-1">{note}</p>}
    </div>
  );
}

function Fact({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div>
      <dt className="text-[10px] text-slate-500 uppercase font-bold">{label}</dt>
      <dd className={cn("text-xl font-bold", tone ?? "text-slate-700")}>{value}</dd>
    </div>
  );
}

/**
 * How the question bank lines up with the standards: what a district or
 * funder asks for. It describes the bank, not a class, so it sits folded
 * below the class results.
 */
function StandardsCoverage({ questions }: { questions: Question[] }) {
  const groups = useMemo(() => {
    const coverage = standardsCoverage(questions);
    return [
      { label: "Student · CSTA K-12 CS Standards", rows: coverage.csta },
      { label: "Student · ISTE Standards for Students", rows: coverage.iste },
      { label: "Student · CYBER.ORG K-12 Cybersecurity", rows: coverage.cyberOrg },
      { label: "Workforce · NICE Framework", rows: coverage.nice },
      { label: "Workforce · CompTIA Security+ (SY0-701)", rows: coverage.securityPlus },
    ];
  }, [questions]);

  return (
    <details data-testid="standards-coverage" className={cn(CARD, "group")}>
      <summary className="cursor-pointer list-none flex items-center justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 rounded-lg">
        <span>
          <span className="block text-lg font-bold text-slate-800">Standards coverage of the question bank</span>
          <span className="block text-sm text-slate-500">
            How the {questions.length} questions line up with student standards and the workforce framework.
          </span>
        </span>
        <span className="text-sm font-bold text-blue-700 whitespace-nowrap group-open:hidden">Show</span>
        <span className="text-sm font-bold text-blue-700 whitespace-nowrap hidden group-open:inline">Hide</span>
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-xs text-slate-500">
          Alignment of the question bank to both anchors Project AIDE asks for: student-learning standards and
          the workforce framework. Student-standard identifiers follow AIDE's K-12 crosswalk and are
          representative: confirm them against the current published standards, and add your state's CS /
          digital-literacy standards.
        </p>
        <div className="grid md:grid-cols-2 gap-6">
          {groups.map((g) => (
            <div key={g.label} className="space-y-2">
              <p className={EYEBROW}>{g.label}</p>
              {g.rows.length === 0 ? (
                <p className="text-sm text-slate-400">No alignment recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {g.rows.map((r) => (
                    <li
                      key={r.standard}
                      className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      <span className="text-sm text-slate-700">{r.standard}</span>
                      <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                        {r.questionCount} question{r.questionCount === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
