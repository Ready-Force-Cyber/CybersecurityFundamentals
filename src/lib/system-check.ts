// The instructor's system check: what a result looks like, and the one-line
// summary the Host tab shows. The checks themselves run in the browser
// (src/components/admin/SettingsPanel.tsx).

export type CheckLevel = "pass" | "warn" | "fail";

export interface CheckResult {
  label: string;
  level: CheckLevel;
  detail: string;
}

export interface CheckSummary {
  /** The worst level found. */
  level: CheckLevel;
  /** How many results are not a pass. */
  toLookAt: number;
  /** A short line for the Host tab. */
  text: string;
  /** The first result that is not a pass, worst first: what to fix. */
  first?: CheckResult;
}

/** Sum up a finished check in one line. */
export function summarizeCheck(results: readonly CheckResult[]): CheckSummary {
  const fails = results.filter((r) => r.level === "fail");
  const warns = results.filter((r) => r.level === "warn");
  const toLookAt = fails.length + warns.length;
  if (fails.length) {
    return {
      level: "fail",
      toLookAt,
      text: fails.length === 1 ? "System check found a problem" : `System check found ${fails.length} problems`,
      first: fails[0],
    };
  }
  if (warns.length) {
    return {
      level: "warn",
      toLookAt,
      text: `System check: ${warns.length} thing${warns.length === 1 ? "" : "s"} to look at`,
      first: warns[0],
    };
  }
  return { level: "pass", toLookAt: 0, text: "System check passed" };
}
