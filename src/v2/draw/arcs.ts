// A polyline whose sides may be arcs, kept as DXF keeps it: one bulge per side.
import { angleOf, dist, norm360, onCircle, type Curve } from "./geom";
import type { Pt } from "./model";

type Arc = Extract<Curve, { k: "c" }>;
export const curved = (bulge?: number[]) => !!bulge?.some((b) => b);

/** The arc from a to b. Bulge is positive counter-clockwise as seen, while our angles run clockwise. */
export function arcOf(a: Pt, b: Pt, bulge: number): Arc & { reversed: boolean } {
  const chord = dist(a, b), theta = 4 * Math.atan(Math.abs(bulge)), r = chord / 2 / Math.sin(theta / 2);
  const ux = (b.x - a.x) / chord, uy = (b.y - a.y) / chord, h = r * Math.cos(theta / 2), side = bulge > 0 ? 1 : -1;
  // Counter-clockwise on screen has its centre left of the way, which with y down is (uy, -ux).
  const c = { x: (a.x + b.x) / 2 + uy * h * side, y: (a.y + b.y) / 2 - ux * h * side };
  const reversed = bulge > 0;
  return { k: "c", c, r, a0: angleOf(c, reversed ? b : a), sweep: (theta * 180) / Math.PI, reversed };
}

export function sides(pts: Pt[], closed: boolean | undefined, bulge?: number[]): Curve[] {
  return pts.slice(0, closed ? pts.length : -1).map((a, i): Curve => {
    const b = pts[(i + 1) % pts.length], bend = bulge?.[i];
    if (!bend || dist(a, b) < 0.1) return { k: "s", a, b };
    const { reversed: _, ...arc } = arcOf(a, b, bend);
    return arc;
  });
}

/** The path as straight pieces, fine enough for screen and paper. */
export function flatten(pts: Pt[], closed: boolean | undefined, bulge?: number[]): Pt[] {
  if (!curved(bulge)) return pts;
  const out: Pt[] = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], bend = bulge![i];
    out.push(a);
    if (!bend || dist(a, b) < 0.1) continue;
    const arc = arcOf(a, b, bend), steps = Math.max(2, Math.ceil(arc.sweep / 6));
    for (let k = 1; k < steps; k++) out.push(onCircle(arc.c, arc.r, arc.a0 + arc.sweep * (arc.reversed ? 1 - k / steps : k / steps)));
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

/** Halfway along a side. */
export function midOf(a: Pt, b: Pt, bulge = 0): Pt {
  if (!bulge) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const arc = arcOf(a, b, bulge);
  return onCircle(arc.c, arc.r, arc.a0 + arc.sweep / 2);
}
/** The bulge of the arc from a through m to b. */
export function bulgeThrough(a: Pt, m: Pt, b: Pt): number {
  // The angle at m over the chord is 180 degrees less half the arc.
  const at = Math.atan2(a.y - m.y, a.x - m.x), bt = Math.atan2(b.y - m.y, b.x - m.x);
  let d = bt - at;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const half = Math.PI - Math.abs(d);
  // Turning from a to b clockwise on screen, seen from m, means the arc runs counter-clockwise from a.
  const cross = (b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x);
  return Math.tan(half / 2) * (cross > 0 ? 1 : -1);
}
/** The arc from a to b that leaves a in the direction `heading` (degrees), as CAD continues a polyline. */
export function tangentBulge(a: Pt, b: Pt, heading: number): number {
  let turn = norm360(angleOf(a, b) - heading);
  if (turn > 180) turn -= 360;
  // Turning clockwise on screen is negative; straight back has no arc.
  return Math.abs(turn) > 179 ? 0 : -Math.tan((turn * Math.PI) / 360);
}
/** Direction in which side a-b arrives at b, degrees. */
export function headingAt(a: Pt, b: Pt, bulge = 0): number {
  return norm360(angleOf(a, b) - (2 * Math.atan(bulge) * 180) / Math.PI);
}
