// The six-character code a class types to join a session.

/** No I, O, 0 or 1: they are too easy to misread off a projector. */
export const SESSION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SESSION_CODE_LENGTH = 6;

const SHAPE = /^[A-HJ-NP-Z2-9]{6}$/;

/**
 * The code in capitals if it could be a session code, else null. Checked
 * before a session is looked up, so junk addresses cost nothing.
 */
export function parseSessionCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return SHAPE.test(code) ? code : null;
}
