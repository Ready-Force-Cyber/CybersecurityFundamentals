import { describe, it, expect } from "vitest";
import { summarizeCheck, type CheckResult } from "../src/lib/system-check";

const r = (level: CheckResult["level"], label: string): CheckResult => ({ level, label, detail: `${label} detail` });

describe("summarizeCheck", () => {
  it("says so when everything passed", () => {
    expect(summarizeCheck([r("pass", "a"), r("pass", "b")])).toEqual({
      level: "pass",
      toLookAt: 0,
      text: "System check passed",
    });
  });

  it("counts things to look at", () => {
    const one = summarizeCheck([r("pass", "a"), r("warn", "Coverage")]);
    expect(one.level).toBe("warn");
    expect(one.text).toBe("System check: 1 thing to look at");
    expect(one.first?.label).toBe("Coverage");
    expect(summarizeCheck([r("warn", "a"), r("warn", "b")]).text).toBe("System check: 2 things to look at");
  });

  it("puts a problem ahead of a warning", () => {
    const s = summarizeCheck([r("warn", "Coverage"), r("fail", "Answer key"), r("pass", "ok")]);
    expect(s.level).toBe("fail");
    expect(s.text).toBe("System check found a problem");
    expect(s.first?.label).toBe("Answer key");
    expect(s.toLookAt).toBe(2);
    expect(summarizeCheck([r("fail", "a"), r("fail", "b")]).text).toBe("System check found 2 problems");
  });

  it("treats an empty check as a pass", () => {
    expect(summarizeCheck([]).level).toBe("pass");
  });
});
