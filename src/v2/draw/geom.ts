// Plane geometry of the drawing tools. Pure; millimetres, y down, angles clockwise on screen.
import type { Pt } from "./model";

export const EPS = 0.5;
const RAD = Math.PI / 180;
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const norm360 = (d: number) => ((d % 360) + 360) % 360;
export const angleOf = (c: Pt, p: Pt) => norm360(Math.atan2(p.y - c.y, p.x - c.x) / RAD);
export const onCircle = (c: Pt, r: number, deg: number): Pt => ({ x: c.x + r * Math.cos(deg * RAD), y: c.y + r * Math.sin(deg * RAD) });
export const round = (p: Pt): Pt => ({ x: Math.round(p.x * 10) / 10 + 0, y: Math.round(p.y * 10) / 10 + 0 });
export const inArc = (a0: number, sweep: number, deg: number, slack = 0.01) => { const d = norm360(deg - a0); return d <= sweep + slack || d >= 360 - slack; };

export type Curve = { k: "s"; a: Pt; b: Pt } | { k: "c"; c: Pt; r: number; a0: number; sweep: number };

/** Closest point of a curve. */
export function nearestOn(cv: Curve, p: Pt): Pt {
  if (cv.k === "s") {
    const dx = cv.b.x - cv.a.x, dy = cv.b.y - cv.a.y, l2 = dx * dx + dy * dy;
    return lerp(cv.a, cv.b, l2 ? Math.max(0, Math.min(1, ((p.x - cv.a.x) * dx + (p.y - cv.a.y) * dy) / l2)) : 0);
  }
  const a = angleOf(cv.c, p);
  if (inArc(cv.a0, cv.sweep, a)) return onCircle(cv.c, cv.r, a);
  const s = onCircle(cv.c, cv.r, cv.a0), e = onCircle(cv.c, cv.r, cv.a0 + cv.sweep);
  return dist(p, s) < dist(p, e) ? s : e;
}
/** Foot of the perpendicular from `from`, when it falls on the curve. */
export function footOn(cv: Curve, from: Pt): Pt[] {
  if (cv.k === "s") {
    const dx = cv.b.x - cv.a.x, dy = cv.b.y - cv.a.y, l2 = dx * dx + dy * dy, t = l2 ? ((from.x - cv.a.x) * dx + (from.y - cv.a.y) * dy) / l2 : -1;
    return t >= 0 && t <= 1 ? [lerp(cv.a, cv.b, t)] : [];
  }
  const a = angleOf(cv.c, from);
  return [a, a + 180].filter((d) => inArc(cv.a0, cv.sweep, d)).map((d) => onCircle(cv.c, cv.r, d));
}
/** Where two lines cross, as parameters along each; null when parallel. */
export function lineCross(a: Pt, b: Pt, c: Pt, d: Pt): { t: number; u: number; at: Pt } | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1)) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den, u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  return { t, u, at: { x: a.x + rx * t, y: a.y + ry * t } };
}
/** Points of a line (unbounded) on a circle, as parameters along a-b. */
function lineCircle(a: Pt, b: Pt, c: Pt, r: number): number[] {
  const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - c.x, fy = a.y - c.y, A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), disc = B * B - 4 * A * (fx * fx + fy * fy - r * r);
  if (!A || disc < -1e-6 * A * r) return [];
  const q = Math.sqrt(Math.max(0, disc));
  return q < 1e-6 ? [-B / (2 * A)] : [(-B - q) / (2 * A), (-B + q) / (2 * A)];
}
const slackT = (a: Pt, b: Pt) => EPS / (dist(a, b) || 1);
const onArc = (cv: Extract<Curve, { k: "c" }>, p: Pt) => inArc(cv.a0, cv.sweep, angleOf(cv.c, p), (EPS / cv.r) / RAD);
/** All points two curves share (parallel overlaps count as none). */
export function intersect(p: Curve, q: Curve): Pt[] {
  if (p.k === "s" && q.k === "s") {
    const x = lineCross(p.a, p.b, q.a, q.b), s = slackT(p.a, p.b), u = slackT(q.a, q.b);
    return x && x.t >= -s && x.t <= 1 + s && x.u >= -u && x.u <= 1 + u ? [x.at] : [];
  }
  if (p.k === "s" && q.k === "c") { const s = slackT(p.a, p.b); return lineCircle(p.a, p.b, q.c, q.r).filter((t) => t >= -s && t <= 1 + s).map((t) => lerp(p.a, p.b, t)).filter((x) => onArc(q, x)); }
  if (p.k === "c" && q.k === "s") return intersect(q, p);
  const a = p as Extract<Curve, { k: "c" }>, b = q as Extract<Curve, { k: "c" }>, d = dist(a.c, b.c);
  if (d < 1e-6 || d > a.r + b.r + EPS || d < Math.abs(a.r - b.r) - EPS) return [];
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a.r * a.r - along * along)), m = lerp(a.c, b.c, along / d), ux = (b.c.x - a.c.x) / d, uy = (b.c.y - a.c.y) / d;
  return (h < EPS ? [m] : [{ x: m.x - uy * h, y: m.y + ux * h }, { x: m.x + uy * h, y: m.y - ux * h }]).filter((x) => onArc(a, x) && onArc(b, x));
}

export const edges = (pts: Pt[], closed?: boolean): Array<Extract<Curve, { k: "s" }>> => pts.slice(0, closed ? pts.length : -1).map((a, i) => ({ k: "s", a, b: pts[(i + 1) % pts.length] }));
export const pathLength = (pts: Pt[], closed?: boolean) => edges(pts, closed).reduce((n, e) => n + dist(e.a, e.b), 0);
export const signedArea = (p: Pt[]) => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a.x * b.y - b.x * a.y; }, 0) / 2;
export function inside(p: Pt, poly: Pt[]): boolean {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) yes = !yes;
  }
  return yes;
}

/** Point at a length along a path, with the direction there. */
export function along(pts: Pt[], closed: boolean, s: number): Pt {
  for (const e of edges(pts, closed)) { const l = dist(e.a, e.b); if (s <= l && l) return lerp(e.a, e.b, s / l); s -= l; }
  return closed ? pts[0] : pts[pts.length - 1];
}
/** Length along the path to the point of it nearest to `p`. */
export function paramOf(pts: Pt[], closed: boolean, p: Pt): number {
  let best = 0, off = Infinity, run = 0;
  for (const e of edges(pts, closed)) { const q = nearestOn(e, p), d = dist(p, q); if (d < off) { off = d; best = run + dist(e.a, q); } run += dist(e.a, e.b); }
  return best;
}
/** The part of a path between two lengths, `from` before `to`; on a closed path `to` may run past the end. */
export function slice(pts: Pt[], closed: boolean, from: number, to: number): Pt[] {
  const total = pathLength(pts, closed), out = [along(pts, closed, ((from % total) + total) % total || 0)];
  let run = 0;
  const marks: Array<[number, Pt]> = [];
  for (const e of edges(pts, closed)) { run += dist(e.a, e.b); marks.push([run, e.b]); }
  if (closed) for (const [s, p] of [...marks]) marks.push([s + total, p]);
  for (const [s, p] of marks) if (s > from + EPS && s < to - EPS) out.push(p);
  out.push(along(pts, closed, closed && to > total ? to - total : to));
  return out;
}

/**
 * A parallel copy `d` away, on the side where `side` lies. Corners stay sharp. Null when the shape is too
 * small for it (an edge would turn round or the copy would cross itself).
 */
export function offsetPath(input: Pt[], closed: boolean, d: number, side: Pt): Pt[] | null {
  const pts = input.filter((p, i) => !i || dist(p, input[i - 1]) > EPS);
  if (closed && pts.length > 2 && dist(pts[0], pts[pts.length - 1]) <= EPS) pts.pop();
  if (pts.length < 2 || !(d > 0)) return null;
  const list = edges(pts, closed);
  let sign: number;
  if (closed) sign = inside(side, pts) === signedArea(pts) > 0 ? 1 : -1;
  else {
    const near = list.reduce((a, b) => (dist(side, nearestOn(b, side)) < dist(side, nearestOn(a, side)) ? b : a));
    sign = (near.b.x - near.a.x) * (side.y - near.a.y) - (near.b.y - near.a.y) * (side.x - near.a.x) >= 0 ? 1 : -1;
  }
  const moved = list.map((e) => { const l = dist(e.a, e.b), nx = (-(e.b.y - e.a.y) / l) * sign * d, ny = ((e.b.x - e.a.x) / l) * sign * d; return { a: { x: e.a.x + nx, y: e.a.y + ny }, b: { x: e.b.x + nx, y: e.b.y + ny } }; });
  const join = (p: { a: Pt; b: Pt }, q: { a: Pt; b: Pt }) => lineCross(p.a, p.b, q.a, q.b)?.at ?? p.b;
  const out = closed ? moved.map((e, i) => join(moved[(i + moved.length - 1) % moved.length], e)) : [moved[0].a, ...moved.slice(1).map((e, i) => join(moved[i], e)), moved[moved.length - 1].b];
  const made = edges(out, closed);
  if (made.some((e, i) => (e.b.x - e.a.x) * (list[i].b.x - list[i].a.x) + (e.b.y - e.a.y) * (list[i].b.y - list[i].a.y) <= 0)) return null;
  for (let i = 0; i < made.length; i++) for (let k = i + 2; k < made.length; k++) {
    if (closed && i === 0 && k === made.length - 1) continue;
    if (intersect(made[i], made[k]).length) return null;
  }
  return out.map(round);
}

/** Cuts away the part of a path around `pick`, up to the nearest crossings. The pieces that stay; null when nothing crosses it. */
export function trimPath(pts: Pt[], closed: boolean, cutters: Curve[], pick: Pt): Array<{ pts: Pt[] }> | null {
  const total = pathLength(pts, closed), hits: number[] = [];
  let run = 0;
  for (const e of edges(pts, closed)) { for (const c of cutters) for (const x of intersect(e, c)) hits.push(run + dist(e.a, x)); run += dist(e.a, e.b); }
  const at = paramOf(pts, closed, pick), cuts = [...new Set(hits.map((h) => Math.round(h * 10) / 10))].sort((a, b) => a - b).filter((h) => closed || (h > EPS && h < total - EPS));
  if (!cuts.length || (closed && cuts.length < 2)) return null;
  const below = [...cuts].reverse().find((h) => h <= at), above = cuts.find((h) => h > at);
  if (closed) {
    const from = above ?? cuts[0], to = below ?? cuts[cuts.length - 1];
    return [{ pts: slice(pts, true, from, to > from ? to : to + total).map(round) }];
  }
  return [below !== undefined ? slice(pts, false, 0, below) : null, above !== undefined ? slice(pts, false, above, total) : null].filter((p): p is Pt[] => !!p).map((p) => ({ pts: p.map(round) }));
}
/** The same for a circle or an arc: the arcs that stay. */
export function trimArc(c: Extract<Curve, { k: "c" }>, cutters: Curve[], pick: Pt): Array<{ a0: number; sweep: number }> | null {
  const full = c.sweep >= 360, rel = (p: Pt) => norm360(angleOf(c.c, p) - c.a0);
  const cuts = [...new Set(cutters.flatMap((q) => intersect(c, q)).map((p) => Math.round(rel(p) * 1000) / 1000))].sort((a, b) => a - b).filter((a) => full || (a > 0.01 && a < c.sweep - 0.01));
  if (!cuts.length || (full && cuts.length < 2)) return null;
  const at = rel(pick), below = [...cuts].reverse().find((h) => h <= at), above = cuts.find((h) => h > at);
  if (full) { const from = above ?? cuts[0], to = below ?? cuts[cuts.length - 1]; return [{ a0: norm360(c.a0 + from), sweep: norm360(to - from) || 360 }]; }
  return [below !== undefined ? { a0: c.a0, sweep: below } : null, above !== undefined ? { a0: norm360(c.a0 + above), sweep: c.sweep - above } : null].filter((x): x is { a0: number; sweep: number } => !!x);
}

/** Lengthens the end of an open path nearest to `pick` to the first boundary ahead of it. Null when there is none. */
export function extendPath(pts: Pt[], boundaries: Curve[], pick: Pt): Pt[] | null {
  const atStart = paramOf(pts, false, pick) < pathLength(pts) / 2, end = atStart ? pts[0] : pts[pts.length - 1], prev = atStart ? pts[1] : pts[pts.length - 2], l = dist(prev, end);
  if (!l) return null;
  const far = { x: end.x + ((end.x - prev.x) / l) * 1e7, y: end.y + ((end.y - prev.y) / l) * 1e7 };
  let best: Pt | null = null;
  for (const b of boundaries) for (const x of intersect({ k: "s", a: end, b: far }, b)) if (dist(end, x) > EPS && (!best || dist(end, x) < dist(end, best))) best = x;
  if (!best) return null;
  return atStart ? [round(best), ...pts.slice(1)] : [...pts.slice(0, -1), round(best)];
}

/** Circle through three points, and the arc from the first over the second to the third. */
export function arcBy3(a: Pt, b: Pt, c: Pt): Extract<Curve, { k: "c" }> | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1) return null;
  const sq = (p: Pt) => p.x * p.x + p.y * p.y;
  const o = { x: (sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / d, y: (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / d };
  const from = angleOf(o, a), mid = norm360(angleOf(o, b) - from), to = norm360(angleOf(o, c) - from);
  return { k: "c", c: round(o), r: Math.round(dist(o, a) * 10) / 10, ...(mid < to ? { a0: from, sweep: to } : { a0: angleOf(o, c), sweep: 360 - to }) };
}

/** Corner of two lines, sharp (r = 0) or rounded. `pa`/`pb` say which side of each line stays. */
export function fillet(a: [Pt, Pt], pa: Pt, b: [Pt, Pt], pb: Pt, r: number): { a: [Pt, Pt]; b: [Pt, Pt]; arc: Extract<Curve, { k: "c" }> | null } | null {
  const x = lineCross(a[0], a[1], b[0], b[1]);
  if (!x) return null;
  const X = x.at;
  const keep = (l: [Pt, Pt], pick: Pt) => {
    const len = dist(l[0], l[1]), ux = (l[1].x - l[0].x) / len, uy = (l[1].y - l[0].y) / len, side = Math.sign((pick.x - X.x) * ux + (pick.y - X.y) * uy) || 1;
    // The end of the line on the picked side of the corner stays; the other one is moved.
    const reach = l.map((p) => ((p.x - X.x) * ux + (p.y - X.y) * uy) * side), far = reach[0] > reach[1] ? 0 : 1;
    return { dir: { x: ux * side, y: uy * side }, far, reach: reach[far] };
  };
  const A = keep(a, pa), B = keep(b, pb), theta = Math.acos(Math.max(-1, Math.min(1, A.dir.x * B.dir.x + A.dir.y * B.dir.y)));
  const t = r > 0 ? r / Math.tan(theta / 2) : 0;
  if (!(theta > 1e-4) || !(t < A.reach && t < B.reach)) return null;
  const tip = (k: ReturnType<typeof keep>) => round({ x: X.x + k.dir.x * t, y: X.y + k.dir.y * t });
  const set = (l: [Pt, Pt], k: ReturnType<typeof keep>): [Pt, Pt] => (k.far === 0 ? [l[0], tip(k)] : [tip(k), l[1]]);
  let arc: Extract<Curve, { k: "c" }> | null = null;
  if (r > 0) {
    const bx = A.dir.x + B.dir.x, by = A.dir.y + B.dir.y, bl = Math.hypot(bx, by), h = r / Math.sin(theta / 2), c = { x: X.x + (bx / bl) * h, y: X.y + (by / bl) * h };
    const s = angleOf(c, tip(A)), e = angleOf(c, tip(B)), sweep = norm360(e - s);
    arc = { k: "c", c: round(c), r, ...(sweep <= 180 ? { a0: s, sweep } : { a0: e, sweep: 360 - sweep }) };
  }
  return { a: set(a, A), b: set(b, B), arc };
}

/** Parallel lines across a closed ring, `spacing` apart, at `deg` degrees. */
export function hatchLines(ring: Pt[], deg: number, spacing: number): Array<[Pt, Pt]> {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  // Turn the ring so the lines are level, cut it with them, and turn the pieces back.
  const flat = ring.map((p) => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s })), back = (x: number, y: number): Pt => round({ x: x * c - y * s, y: x * s + y * c });
  const lo = Math.min(...flat.map((p) => p.y)), hi = Math.max(...flat.map((p) => p.y)), out: Array<[Pt, Pt]> = [];
  for (let y = Math.floor(lo / spacing) * spacing + spacing / 2; y < hi; y += spacing) {
    if (y <= lo) continue;
    const xs: number[] = [];
    for (let i = 0; i < flat.length; i++) { const a = flat[i], b = flat[(i + 1) % flat.length]; if (a.y > y !== b.y > y) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([back(xs[i], y), back(xs[i + 1], y)]);
  }
  return out;
}

/** Chains paths that touch end to end. `used` tells which inputs went into each result. */
export function joinPaths(paths: Pt[][], tol = 1): Array<{ pts: Pt[]; closed: boolean; used: number[] }> {
  const left = new Set(paths.map((_, i) => i)), out: Array<{ pts: Pt[]; closed: boolean; used: number[] }> = [];
  while (left.size) {
    const first = left.values().next().value as number;
    left.delete(first);
    let pts = [...paths[first]];
    const used = [first];
    for (let grown = true; grown; ) {
      grown = false;
      for (const i of left) {
        let p = paths[i];
        const head = pts[0], tail = pts[pts.length - 1];
        if (dist(p[0], tail) <= tol) pts = [...pts, ...p.slice(1)];
        else if (dist(p[p.length - 1], tail) <= tol) pts = [...pts, ...[...p].reverse().slice(1)];
        else if (dist(p[p.length - 1], head) <= tol) pts = [...p.slice(0, -1), ...pts];
        else if (dist(p[0], head) <= tol) pts = [...[...p].reverse().slice(0, -1), ...pts];
        else continue;
        left.delete(i); used.push(i); grown = true;
      }
    }
    const closed = pts.length > 3 && dist(pts[0], pts[pts.length - 1]) <= tol;
    if (closed) pts.pop();
    out.push({ pts, closed, used });
  }
  return out;
}

// ------------------------------------------------------------------ moving, turning, mirroring
/** x' = a x + c y + e, y' = b x + d y + f. Only rigid moves and mirrors are used, so sizes never change. */
export interface Move { a: number; b: number; c: number; d: number; e: number; f: number }
export const apply = (m: Move, p: Pt): Pt => round({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f });
export const shift = (dx: number, dy: number): Move => ({ a: 1, b: 0, c: 0, d: 1, e: dx, f: dy });
export function turn(o: Pt, deg: number): Move {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  return { a: c, b: s, c: -s, d: c, e: o.x - c * o.x + s * o.y, f: o.y - s * o.x - c * o.y };
}
export function mirrorOver(p: Pt, q: Pt): Move {
  const t = 2 * Math.atan2(q.y - p.y, q.x - p.x), c = Math.cos(t), s = Math.sin(t);
  return { a: c, b: s, c: s, d: -c, e: p.x - c * p.x - s * p.y, f: p.y - s * p.x + c * p.y };
}
export const isMirror = (m: Move) => m.a * m.d - m.b * m.c < 0;
/** Where a direction (degrees) points after the move. */
export const turned = (m: Move, deg: number) => norm360(Math.atan2(m.b * Math.cos(deg * RAD) + m.d * Math.sin(deg * RAD), m.a * Math.cos(deg * RAD) + m.c * Math.sin(deg * RAD)) / RAD);
