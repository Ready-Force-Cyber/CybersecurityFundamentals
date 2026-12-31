import { describe, it, expect } from "vitest";
import { parseSessionCode, SESSION_CODE_ALPHABET } from "../src/lib/session-code";

describe("parseSessionCode", () => {
  it("accepts a six-character code, in either case", () => {
    expect(parseSessionCode("ABCDEF")).toBe("ABCDEF");
    expect(parseSessionCode("abc234")).toBe("ABC234");
    expect(parseSessionCode(" zzzz99 ")).toBe("ZZZZ99");
  });

  it("accepts every character a code can be made of", () => {
    for (const ch of SESSION_CODE_ALPHABET) expect(parseSessionCode(ch.repeat(6))).toBe(ch.repeat(6));
  });

  it("refuses anything that could not be a code", () => {
    for (const bad of ["", "ABCDE", "ABCDEFG", "ABC DEF", "ABC-EF", "ABCDE0", "ABCDE1", "ABCDEI", "ABCDEO", "__proto__", "../../x", "ÀBCDEF"]) {
      expect(parseSessionCode(bad)).toBeNull();
    }
    for (const bad of [undefined, null, 123456, {}, ["ABCDEF"]]) expect(parseSessionCode(bad)).toBeNull();
  });
});
