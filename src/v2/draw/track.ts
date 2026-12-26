// Guides from points the pointer has passed over, level, upright and along the roof, and the grid.
import { angleOf, lineCross, norm360 } from "./geom";
import type { Pt } from "./model";
import type { Index } from "./snap";

export interface Held { at: Pt; dirs: number[] }
/** The directions a point can be followed in: level, upright, and along and across the lines that meet there. */
export function hold(index: Index, at: Pt): Held {
  const dirs = [0, 90];
  for (const e of index.near(at, 2)) {
    if (e.c.k !== "s") continue;
    const a = norm360(angleOf(e.c.a, e.c.b)) % 180;
    for (const d of [a, (a + 90) % 180]) if (dirs.every((x) => Math.min(Math.abs(x - d), 180 - Math.abs(x - d)) > 0.2)) dirs.push(d);
    if (dirs.length >= 8) break;
  }
  return { at, dirs };
}

interface Line { from: Pt; dir: number; off: number; at: Pt }
/** Where the pointer lands on a guide, or on the crossing of two, with the guides to draw. */
export function track(p: Pt, held: Held[], tol: number): { at: Pt; guides: Array<[Pt, Pt]> } | null {
  const near: Line[] = [];
  for (const h of held) for (const dir of h.dirs) {
    const c = Math.cos((dir * Math.PI) / 180), s = Math.sin((dir * Math.PI) / 180), t = (p.x - h.at.x) * c + (p.y - h.at.y) * s, at = { x: h.at.x + c * t, y: h.at.y + s * t }, off = Math.hypot(p.x - at.x, p.y - at.y);
    if (off <= tol && Math.abs(t) > tol) near.push({ from: h.at, dir, off, at });
  }
  if (!near.length) return null;
  near.sort((a, b) => a.off - b.off);
  const tip = (l: Line): Pt => ({ x: l.from.x + Math.cos((l.dir * Math.PI) / 180), y: l.from.y + Math.sin((l.dir * Math.PI) / 180) });
  const round = (q: Pt) => ({ x: Math.round(q.x), y: Math.round(q.y) });
  for (const other of near.slice(1)) {
    const x = lineCross(near[0].from, tip(near[0]), other.from, tip(other));
    if (x && Math.hypot(x.at.x - p.x, x.at.y - p.y) <= tol * 2) return { at: round(x.at), guides: [[near[0].from, x.at], [other.from, x.at]] };
  }
  return { at: round(near[0].at), guides: [[near[0].from, near[0].at]] };
}

export const onGrid = (p: Pt, step: number): Pt => ({ x: Math.round(p.x / step) * step + 0, y: Math.round(p.y / step) * step + 0 });
