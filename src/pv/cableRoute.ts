import type { Pt } from "../v2/draft";

const square = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/** The nearest point on a tray, and how far along the tray it lies. */
function nearest(tray: Pt[], p: Pt): { at: Pt; s: number } {
  let best = { at: tray[0], s: 0 }, d = Infinity, s = 0;
  for (let i = 1; i < tray.length; i++) {
    const a = tray[i - 1], b = tray[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (!len) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len))), at = { x: a.x + t * dx, y: a.y + t * dy }, e = Math.hypot(p.x - at.x, p.y - at.y);
    if (e < d) { d = e; best = { at, s: s + t * len }; }
    s += len;
  }
  return best;
}
/**
 * Cable from a module to its inverter, in millimetres. It lies in the shortest tray that is of use: one that is
 * further away than the inverter itself is not. Off the tray, and without one, it runs square to the canvas.
 */
export function cableRun(from: Pt, to: Pt, trays: Pt[][]): { mm: number; tray: boolean } {
  const direct = square(from, to);
  let best = Infinity;
  for (const t of trays) {
    if (t.length < 2) continue;
    const a = nearest(t, from), b = nearest(t, to), off = square(from, a.at) + square(b.at, to);
    if (off < direct) best = Math.min(best, off + Math.abs(a.s - b.s));
  }
  return best < Infinity ? { mm: best, tray: true } : { mm: direct, tray: false };
}
