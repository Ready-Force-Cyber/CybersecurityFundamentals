// Request limits shared by the Node server and the Cloudflare Worker.

export interface RateEntry {
  count: number;
  resetAt: number;
}
/** limit key → how many requests it has made in its current window. */
export type RateTable = Record<string, RateEntry>;

/**
 * The most keys a table holds. Under a flood from very many addresses the
 * table would otherwise grow until it could not be saved, and then sign-in and
 * joining would fail for everyone. Past the cap, the entries closest to
 * expiring are dropped: limits loosen during the flood, but nothing breaks.
 */
export const MAX_RATE_KEYS = 5000;

/** Drop finished windows, then the soonest-to-expire entries past the cap. */
export function pruneRates(table: RateTable, now: number, maxKeys = MAX_RATE_KEYS): RateTable {
  const live = Object.entries(table).filter(([, e]) => e && now <= e.resetAt);
  if (live.length > maxKeys) {
    live.sort((a, b) => b[1].resetAt - a[1].resetAt);
    live.length = maxKeys;
  }
  return Object.fromEntries(live);
}

/** The entry stored for `key` itself, never something a plain object inherits. */
const ownEntry = (table: RateTable, key: string): RateEntry | undefined =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;

/** Store an entry as the table's own property, whatever the key is called. */
const setEntry = (table: RateTable, key: string, entry: RateEntry): void => {
  Object.defineProperty(table, key, { value: entry, enumerable: true, writable: true, configurable: true });
};

/** True when `key` has used up its limit, without counting this request. */
export function isOverLimit(table: RateTable, key: string, limit: number, now: number): boolean {
  const e = ownEntry(table, key);
  return !!e && now <= e.resetAt && e.count >= limit;
}

/**
 * Count one request against `key`. Returns the table to store and whether the
 * request is over the limit (in which case it is not counted again).
 */
export function recordHit(
  table: RateTable,
  key: string,
  limit: number,
  windowMs: number,
  now: number,
  maxKeys = MAX_RATE_KEYS,
): { table: RateTable; limited: boolean } {
  const next = pruneRates(table, now, maxKeys);
  const e = ownEntry(next, key);
  if (!e) {
    setEntry(next, key, { count: 1, resetAt: now + windowMs });
    return { table: pruneRates(next, now, maxKeys), limited: false };
  }
  if (e.count >= limit) return { table: next, limited: true };
  setEntry(next, key, { count: e.count + 1, resetAt: e.resetAt });
  return { table: next, limited: false };
}

/**
 * Failed instructor sign-ins allowed from everyone together, per window. The
 * per-address limit alone doesn't hold against someone with many addresses;
 * this bounds how many passwords can be tried at all (about 7,000 a day).
 * While it is reached, new sign-ins are refused for everyone; instructors who
 * are already signed in are not affected.
 */
export const FAILED_SIGN_IN_LIMIT = 50;
export const FAILED_SIGN_IN_WINDOW_MS = 10 * 60_000;
export const FAILED_SIGN_IN_KEY = "login-failed:all";
export const SIGN_IN_PAUSED_MESSAGE =
  "Too many wrong passwords have been tried. Sign-in is paused for a few minutes. Try again shortly.";

/**
 * What to count an address as. An IPv4 address counts as itself. One IPv6
 * customer is normally handed a whole /64 (18 quintillion addresses), so IPv6
 * is counted by its /64: otherwise a single attacker gets a fresh allowance
 * with every address they pick.
 */
export function rateKeyForAddress(address: string | undefined | null): string {
  const raw = (address ?? "").trim().toLowerCase();
  if (!raw) return "unknown";
  if (!raw.includes(":")) return raw;

  // Drop a zone id (fe80::1%eth0) and unwrap an IPv4 address carried in IPv6.
  const ip = raw.split("%")[0];
  const mapped = /^(?:::ffff:|::)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped) return mapped[1];

  const [head, tail = ""] = ip.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  const groups = ip.includes("::")
    ? [...headParts, ...Array(Math.max(0, 8 - headParts.length - tailParts.length)).fill("0"), ...tailParts]
    : headParts;
  if (groups.length < 4 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g) && !g.includes("."))) return raw;
  const prefix = groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, ""));
  return `${prefix.join(":")}::/64`;
}
