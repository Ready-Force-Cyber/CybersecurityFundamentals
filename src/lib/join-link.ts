import { encode } from "uqr";
import { parseSessionCode } from "./session-code";

// The link (and QR code) a host shows so students can join without typing the
// address and the code by hand.
//
// The code rides in the part of the address after "#". Browsers never send
// that part to a server, so it stays out of server logs and visit statistics.

/** The address that opens the home page with this session's code filled in. */
export function joinLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/#join=${encodeURIComponent(code.toUpperCase())}`;
}

/** The same link without "https://", for showing on a projector. */
export function joinLinkLabel(link: string): string {
  return link.replace(/^https?:\/\//, "");
}

/**
 * The session code a join link carries, or null. Accepts "#join=CODE" and, in
 * case a link is retyped or rewritten along the way, "?join=CODE". Anything
 * that could not be a session code is ignored.
 */
export function readJoinCode(location: { hash?: string; search?: string }): string | null {
  for (const part of [location.hash ?? "", location.search ?? ""]) {
    const value = new URLSearchParams(part.replace(/^[#?]/, "")).get("join");
    const code = parseSessionCode(value);
    if (code) return code;
  }
  return null;
}

/** Quiet zone around a QR code, in modules. The standard asks for four. */
export const QR_QUIET_ZONE = 4;

/**
 * The QR code for some text, as rows of dark (true) and light (false) squares,
 * quiet zone included. Medium error correction: it still scans off a projector
 * with some glare, without making the squares too small.
 */
export function qrModules(text: string): boolean[][] {
  return encode(text, { ecc: "M", border: QR_QUIET_ZONE }).data;
}

/** One SVG path that draws every dark square, each one unit wide. */
export function qrPath(modules: boolean[][]): string {
  let d = "";
  for (let y = 0; y < modules.length; y++) {
    const row = modules[y];
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      // Join a run of dark squares on this row into one rectangle.
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end++;
      d += `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`;
      x = end;
    }
  }
  return d;
}
