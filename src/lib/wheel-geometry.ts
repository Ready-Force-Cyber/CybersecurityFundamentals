import { WHEEL } from "./gameshow";

// Where each wheel segment sits in the 3D scene.
//
// The game describes the wheel the way the 2D one draws it: segment 0 starts
// at the pointer (the top) and segments run clockwise, and a rotation is in
// degrees, clockwise positive (as in CSS). Three.js measures angles in
// radians, anticlockwise from the +x axis. These helpers convert, so the 3D
// wheel stops on exactly the segment the game chose.

/** Degrees per segment. */
export const SEGMENT_DEG = 360 / WHEEL.length;

const DEG = Math.PI / 180;

/** A clockwise-from-the-top angle in degrees, as a Three.js angle in radians. */
export const fromTopClockwise = (degrees: number): number => (90 - degrees) * DEG;

/** The sector a segment occupies, for THREE.CircleGeometry (radians). */
export function segmentSector(index: number): { thetaStart: number; thetaLength: number } {
  return { thetaStart: fromTopClockwise((index + 1) * SEGMENT_DEG), thetaLength: SEGMENT_DEG * DEG };
}

/** The boundary at the start of a segment (where its peg goes), in radians. */
export const boundaryAngle = (index: number): number => fromTopClockwise(index * SEGMENT_DEG);

/** The wheel group's rotation.z for a wheel rotation in degrees. */
export const wheelRotationZ = (degrees: number): number => -degrees * DEG;

/** How far from the hub a segment's label sits, as a share of the face radius. */
export const LABEL_RADIUS = 0.66;

/** The centre of a segment, clockwise from the top, in degrees. */
export const segmentMidDeg = (index: number): number => (index + 0.5) * SEGMENT_DEG;

/**
 * The lines of a segment's label. Point values stay as they are. Word labels
 * ("Lose a Turn") are written in capitals and split over two balanced lines
 * when they have more than one word, so they can be drawn large enough to
 * read inside a narrow segment.
 */
export function wheelLabelLines(label: string, kind: string): string[] {
  if (kind === "points") return [label];
  const words = label.toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words;
  // Try every split point; keep the one whose longer line is shortest. On a
  // tie the later split wins, so a short word stays with the line before it
  // ("LOSE A / TURN", not "LOSE / A TURN").
  let best: string[] = [words.join(" ")];
  let bestLength = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(lines[0].length, lines[1].length);
    if (longest <= bestLength) {
      best = lines;
      bestLength = longest;
    }
  }
  return best;
}
