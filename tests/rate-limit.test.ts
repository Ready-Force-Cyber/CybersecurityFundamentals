import { describe, it, expect } from "vitest";
import { isOverLimit, pruneRates, rateKeyForAddress, recordHit, type RateTable } from "../src/lib/rate-limit";

describe("recordHit", () => {
  it("allows up to the limit, then refuses until the window ends", () => {
    let table: RateTable = {};
    const hits: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = recordHit(table, "k", 3, 1000, 100 + i);
      table = r.table;
      hits.push(r.limited);
    }
    expect(hits).toEqual([false, false, false, true]);
    // A refused request is not counted again, and the window is not extended.
    expect(table.k).toEqual({ count: 3, resetAt: 1100 });
    expect(recordHit(table, "k", 3, 1000, 1101).limited).toBe(false);
  });

  it("keeps keys apart", () => {
    let table = recordHit({}, "a", 1, 1000, 0).table;
    expect(recordHit(table, "a", 1, 1000, 1).limited).toBe(true);
    expect(recordHit(table, "b", 1, 1000, 1).limited).toBe(false);
  });

  it("is not fooled by keys named after built-in properties", () => {
    for (const key of ["constructor", "toString", "__proto__"]) {
      const first = recordHit({}, key, 1, 1000, 0);
      expect(first.limited).toBe(false);
      expect(recordHit(first.table, key, 1, 1000, 1).limited).toBe(true);
    }
    expect(isOverLimit({}, "constructor", 1, 0)).toBe(false);
    expect(({} as any).count).toBeUndefined();
  });

  it("never holds more keys than the cap, however many addresses arrive", () => {
    let table: RateTable = {};
    for (let i = 0; i < 50; i++) table = recordHit(table, `ip-${i}`, 5, 60_000, i, 10).table;
    expect(Object.keys(table)).toHaveLength(10);
    // The newest are the ones kept.
    expect(table["ip-49"]).toBeDefined();
    expect(table["ip-0"]).toBeUndefined();
  });
});

describe("isOverLimit", () => {
  it("looks without counting", () => {
    const table = recordHit(recordHit({}, "k", 2, 1000, 0).table, "k", 2, 1000, 1).table;
    expect(isOverLimit(table, "k", 2, 5)).toBe(true);
    expect(table.k.count).toBe(2);
    expect(isOverLimit(table, "k", 2, 1001)).toBe(false);
    expect(isOverLimit(table, "other", 2, 5)).toBe(false);
  });
});

describe("pruneRates", () => {
  it("drops finished windows", () => {
    expect(pruneRates({ old: { count: 1, resetAt: 5 }, live: { count: 1, resetAt: 50 } }, 10)).toEqual({
      live: { count: 1, resetAt: 50 },
    });
  });
});

describe("rateKeyForAddress", () => {
  it("counts an IPv4 address as itself", () => {
    expect(rateKeyForAddress("203.0.113.7")).toBe("203.0.113.7");
    expect(rateKeyForAddress(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("counts every address in one IPv6 /64 as the same caller", () => {
    const key = rateKeyForAddress("2001:db8:abcd:12:1:2:3:4");
    expect(key).toBe("2001:db8:abcd:12::/64");
    expect(rateKeyForAddress("2001:db8:abcd:12:ffff:ffff:ffff:ffff")).toBe(key);
    expect(rateKeyForAddress("2001:0DB8:ABCD:0012::1")).toBe(key);
    expect(rateKeyForAddress("2001:db8:abcd:13::1")).not.toBe(key);
  });

  it("expands the :: shorthand before taking the prefix", () => {
    expect(rateKeyForAddress("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(rateKeyForAddress("::1")).toBe("0:0:0:0::/64");
    expect(rateKeyForAddress("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("unwraps an IPv4 address carried in IPv6", () => {
    expect(rateKeyForAddress("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("falls back safely on missing or odd input", () => {
    expect(rateKeyForAddress(undefined)).toBe("unknown");
    expect(rateKeyForAddress("")).toBe("unknown");
    expect(rateKeyForAddress("not:an:address:zz:1")).toBe("not:an:address:zz:1");
  });
});
