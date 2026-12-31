// Finding the player a request speaks for.
//
// A session's players are kept in a plain object keyed by player id (it has to
// be one: Durable Object storage holds plain data). Looking a client-supplied
// id up directly is unsafe: every plain object also answers to "__proto__",
// "constructor", "toString" and the rest of Object.prototype, none of which
// has a `token`, so a request with one of those ids and no token used to pass
// the check and be handed JavaScript's base object as its "player".
//
// Everything that acts for a player goes through findPlayer, which only ever
// returns a record the session itself stored.

/** Compare two strings without stopping at the first difference. */
export function tokensMatch(given: unknown, expected: unknown): boolean {
  if (typeof given !== "string" || typeof expected !== "string") return false;
  if (given.length === 0 || expected.length === 0) return false;
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ given.charCodeAt(i % given.length);
  }
  return diff === 0;
}

/** True when `id` names a record the object itself holds (not an inherited one). */
export function hasOwnPlayer(players: object, id: unknown): id is string {
  return typeof id === "string" && id !== "" && Object.prototype.hasOwnProperty.call(players, id);
}

/**
 * The player with this id and token, or null. Both must be strings, the id
 * must be one the session stored, and the token must match exactly.
 */
export function findPlayer<P extends { token: string }>(
  players: Record<string, P>,
  id: unknown,
  token: unknown,
): P | null {
  if (!hasOwnPlayer(players, id)) return null;
  const player = players[id];
  if (!player || typeof player !== "object") return null;
  return tokensMatch(token, player.token) ? player : null;
}
