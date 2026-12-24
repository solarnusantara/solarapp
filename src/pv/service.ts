import type { Pt } from "../v2/draft";
import { spin } from "./turned";

/** A strip without modules along the upper side of a roof, for walking, tray, pipe and safety line. */
export interface Service { mm: number; /** Uphill on the canvas, in degrees clockwise from the x axis. */ dir: number }

const snap = (deg: number): Pt => { const q = ((Math.round(deg / 90) % 4) + 4) % 4; return [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }][q]; };
/** The side of a level field that lies uphill. */
export const sideOf = (dir: number, rot: number): Pt => snap(dir - rot);
const along = (p: Pt, u: Pt) => p.x * u.x + p.y * u.y;
export const reach = (points: Pt[], u: Pt): number => points.reduce((m, p) => Math.max(m, along(p, u)), -Infinity);

/** Cuts the strip off the area for modules. All points on a canvas that is turned back by `rot`; `edge` is the roof itself. */
export function withoutService(area: Pt[], edge: Pt[], s: Service | undefined, rot: number): Pt[] {
  if (!s || !(s.mm > 0)) return area;
  const u = sideOf(s.dir, rot), limit = reach(edge, u) - s.mm, out: Pt[] = [];
  area.forEach((a, i) => {
    const b = area[(i + 1) % area.length], da = along(a, u) - limit, db = along(b, u) - limit;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }); }
  });
  return out;
}

/** The longest part of a-b inside a polygon. null: none of it is. */
export function inside(a: Pt, b: Pt, poly: Pt[]): [Pt, Pt] | null {
  const at = (t: number): Pt => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }), cuts = [0, 1];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], d = (b.x - a.x) * (q.y - p.y) - (b.y - a.y) * (q.x - p.x);
    if (Math.abs(d) < 1e-9) return;
    const t = ((p.x - a.x) * (q.y - p.y) - (p.y - a.y) * (q.x - p.x)) / d, s = ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / d;
    if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
  });
  cuts.sort((x, y) => x - y);
  let best: [number, number] | null = null, from: number | null = null;
  for (let i = 1; i < cuts.length; i++) {
    if (holds(poly, at((cuts[i - 1] + cuts[i]) / 2))) { from ??= cuts[i - 1]; if (!best || cuts[i] - from > best[1] - best[0]) best = [from, cuts[i]]; }
    else from = null;
  }
  return best && best[1] - best[0] > 1e-9 ? [at(best[0]), at(best[1])] : null;
}
function holds(poly: Pt[], p: Pt): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
}
/** Uphill for a roof facing `azimuth`, on a canvas whose north is turned by `north`. */
export const uphill = (azimuth: number, north: number): number => azimuth + north + 90;
export const turnBack = (poly: Pt[], rot: number): Pt[] => (rot ? poly.map((p) => spin(p, -rot)) : poly);
