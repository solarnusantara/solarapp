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
/** `use`: which tray, and from where to where along it the cable lies in it. */
export interface Route { mm: number; tray: boolean; pts: Pt[]; use?: { tray: number; from: number; to: number } }
/**
 * Cable from a module to its inverter, in millimetres. It lies in the shortest tray that is of use: one that is
 * further away than the inverter itself is not. Off the tray, and without one, it runs square to the canvas.
 */
export function cablePath(from: Pt, to: Pt, trays: Pt[][]): Route {
  const direct = square(from, to);
  let best = Infinity, pick: { tray: number; a: { at: Pt; s: number }; b: { at: Pt; s: number } } | null = null;
  trays.forEach((t, i) => {
    if (t.length < 2) return;
    const a = nearest(t, from), b = nearest(t, to), off = square(from, a.at) + square(b.at, to);
    if (off < direct && off + Math.abs(a.s - b.s) < best) { best = off + Math.abs(a.s - b.s); pick = { tray: i, a, b }; }
  });
  const corner = (a: Pt, b: Pt): Pt => ({ x: b.x, y: a.y });
  if (!pick) return { mm: direct, tray: false, pts: [from, corner(from, to), to] };
  const { tray, a, b } = pick as { tray: number; a: { at: Pt; s: number }; b: { at: Pt; s: number } }, t = trays[tray];
  const between: Array<{ p: Pt; s: number }> = [];
  for (let i = 0, s = 0; i < t.length; i++) { if (i) s += Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y); if (s > Math.min(a.s, b.s) && s < Math.max(a.s, b.s)) between.push({ p: t[i], s }); }
  if (a.s > b.s) between.reverse();
  return { mm: best, tray: true, pts: [from, corner(from, a.at), a.at, ...between.map((x) => x.p), b.at, corner(b.at, to), to], use: { tray, from: Math.min(a.s, b.s), to: Math.max(a.s, b.s) } };
}
export function cableRun(from: Pt, to: Pt, trays: Pt[][]): { mm: number; tray: boolean } {
  const r = cablePath(from, to, trays);
  return { mm: r.mm, tray: r.tray };
}
