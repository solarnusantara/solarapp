// Drawing on the 2D canvas: where a click lands, what a typed size means, and what happens to the modules.
// Everything is in millimetres on the canvas, y down.
import type { FieldSegment, Obstacle, Panel, Walkway } from "../PVLayout";
import type { Overlay } from "../pv/overlayModel";
import { planScale } from "../pv/slope";
import { overlap, type TurnedBox } from "../pv/turned";
import { blocks } from "../pv/shape";
import { hasAisles } from "../pv/aisles";

export interface Pt { x: number; y: number }
export interface Snap { at: Pt; kind: "free" | "close" | "corner" | "mid" | "near" | "line"; /** Points the position lines up with, for drawing guides. */ with: Pt[] }
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const round = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });

/**
 * Where the pointer lands: on the first point (closes the shape), on an existing corner, along 45 degree
 * steps or square to the previous edge, or level with another corner. `ortho` allows only level and plumb.
 */
export function snap(raw: Pt, o: { points: Pt[]; targets: Pt[]; /** Middles of edges: a corner nearby goes first. */ mids?: Pt[]; tol: number; ortho?: boolean; off?: boolean }): Snap {
  const { points, tol } = o, last = points[points.length - 1], prev = points[points.length - 2];
  if (o.off) return { at: round(raw), kind: "free", with: [] };
  if (points.length >= 3 && dist(raw, points[0]) <= tol * 1.3) return { at: points[0], kind: "close", with: [] };
  const all = [...points.slice(0, -1), ...o.targets];
  if (!o.ortho) {
    let best: Pt | null = null;
    for (const t of all) if (dist(raw, t) <= tol && (!best || dist(raw, t) < dist(raw, best))) best = t;
    if (best) return { at: round(best), kind: "corner", with: [] };
    for (const t of o.mids ?? []) if (dist(raw, t) <= tol && (!best || dist(raw, t) < dist(raw, best))) best = t;
    if (best) return { at: round(best), kind: "mid", with: [] };
  }
  if (last) {
    const dirs = o.ortho ? [0, 90] : [0, 45, 90, 135];
    if (prev && !o.ortho) { const a = (Math.atan2(last.y - prev.y, last.x - prev.x) * 180) / Math.PI; dirs.push(a, a + 90); }
    let ray: { ux: number; uy: number; d: number; off: number } | null = null;
    for (const deg of dirs) {
      const ux = Math.cos((deg * Math.PI) / 180), uy = Math.sin((deg * Math.PI) / 180), d = (raw.x - last.x) * ux + (raw.y - last.y) * uy, off = Math.abs((raw.x - last.x) * uy - (raw.y - last.y) * ux);
      if ((o.ortho || off <= tol) && (!ray || off < ray.off - 1e-6)) ray = { ux, uy, d, off };
    }
    if (ray) {
      const { ux, uy } = ray;
      let d = Math.round(ray.d / 10) * 10, near = tol, mate: Pt | null = null;
      for (const t of all) for (const c of [Math.abs(ux) > 1e-6 ? (t.x - last.x) / ux : NaN, Math.abs(uy) > 1e-6 ? (t.y - last.y) / uy : NaN]) if (Math.abs(c - ray.d) < near) { near = Math.abs(c - ray.d); d = c; mate = t; }
      return { at: round({ x: last.x + ux * d, y: last.y + uy * d }), kind: "line", with: mate ? [mate] : [] };
    }
  }
  return level(raw, all, tol);
}
/** Lines a point up with the x of one corner and the y of another. */
export function level(raw: Pt, targets: Pt[], tol: number): Snap {
  let x: Pt | null = null, y: Pt | null = null;
  for (const t of targets) {
    if (Math.abs(t.x - raw.x) <= tol && (!x || Math.abs(t.x - raw.x) < Math.abs(x.x - raw.x))) x = t;
    if (Math.abs(t.y - raw.y) <= tol && (!y || Math.abs(t.y - raw.y) < Math.abs(y.y - raw.y))) y = t;
  }
  return { at: round({ x: x ? x.x : raw.x, y: y ? y.y : raw.y }), kind: x || y ? "line" : "free", with: [x, y].filter((p): p is Pt => !!p) };
}

export const middles = (p: Pt[]): Pt[] => p.map((a, i) => { const b = p[(i + 1) % p.length]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; });

/** "12,5" is one length and "12x6" a width and a height, in metres. Returns millimetres. */
export function typedSize(text: string): { a: number; b: number | null } | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:[x×*]\s*(\d+(?:[.,]\d+)?)\s*)?$/i.exec(text);
  if (!m) return null;
  const mm = (s: string) => Math.round(Number(s.replace(",", ".")) * 1000), a = mm(m[1]), b = m[2] === undefined ? null : mm(m[2]);
  return a > 0 && b !== 0 ? { a, b } : null;
}
/** The point at a typed length from `from`, in the direction the pointer shows. */
export function along(from: Pt, toward: Pt, length: number): Pt {
  const d = dist(from, toward);
  return d ? round({ x: from.x + ((toward.x - from.x) / d) * length, y: from.y + ((toward.y - from.y) / d) * length }) : { x: from.x + length, y: from.y };
}
export const rectOf = (a: Pt, b: Pt): Pt[] => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), X = Math.max(a.x, b.x), Y = Math.max(a.y, b.y); return [{ x, y }, { x: X, y }, { x: X, y: Y }, { x, y: Y }]; };
export const areaM2 = (p: Pt[]) => Math.abs(p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a.x * b.y - b.x * a.y; }, 0)) / 2e6;

/** Drops repeated points and points in the middle of a straight edge. */
export function tidy(points: Pt[]): Pt[] {
  let p = points.filter((a, i) => dist(a, points[(i + points.length - 1) % points.length]) >= 10 || points.length === 1);
  for (let again = true; again && p.length > 3; ) {
    again = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
      if (Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / (dist(a, c) || 1) < 5) { p = p.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return p;
}
const side = (a: Pt, b: Pt, c: Pt) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
export function crossesItself(p: Pt[]): boolean {
  for (let i = 0; i < p.length; i++) for (let k = i + 2; k < p.length; k++) {
    if (i === 0 && k === p.length - 1) continue;
    const a = p[i], b = p[(i + 1) % p.length], c = p[k], d = p[(k + 1) % p.length];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
  }
  return false;
}
/** Why a drawn shape cannot hold modules, or null. */
export const badArea = (p: Pt[]): string | null => (p.length < 3 ? "Butuh paling sedikit 3 sudut." : crossesItself(p) ? "Garisnya saling bersilangan. Hapus titik terakhir dengan Backspace." : areaM2(p) < 1 ? "Areanya terlalu kecil." : null);

/** Names go A to Z, then 27, 28. */
export function nextName(names: string[]): string {
  const used = new Set(names.map((n) => /(?:segmen|segment)\s+(\S+)$/i.exec(n)?.[1].toUpperCase()));
  for (let i = 0; ; i++) { const tag = i < 26 ? String.fromCharCode(65 + i) : String(i + 1); if (!used.has(tag)) return `Segmen ${tag}`; }
}
/** A new project comes with one empty rectangle nobody drew. It gives new segments their settings and makes way for the first one. */
export const isStarter = (list: FieldSegment[]): boolean => {
  const s = list[0];
  return list.length === 1 && s.id === "seg-a" && !s.panels.length && s.polygon?.length === 4 && s.polygon[0].x === 2000 && s.polygon[0].y === 2000;
};
export const starterPolygon = (w: number, h: number): Pt[] => rectOf({ x: 2000, y: 2000 }, { x: Math.max(4000, w - 2000), y: Math.max(4000, h - 2000) });

// Modules follow their segment ------------------------------------------------------------------
export interface Keepouts { obstacles: Obstacle[]; walkways: Walkway[] }
type Generate = (s: FieldSegment, obstacles: Obstacle[], walkways: Walkway[]) => Panel[];
const hits = (a: TurnedBox, b: TurnedBox) => overlap(a, b, 1);
const boxOf = (p: Pt[]) => { const x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y)); return { x, y, w: Math.max(...p.map((q) => q.x)) - x, h: Math.max(...p.map((q) => q.y)) - y }; };

/** How many modules the power limit of a segment allows. */
export const roomFor = (seg: Pick<FieldSegment, "maxKwp" | "moduleWatts">): number => (seg.maxKwp && seg.moduleWatts > 0 ? Math.floor((seg.maxKwp * 1000) / seg.moduleWatts + 1e-9) : Infinity);
/** Fills a segment, leaving out places where another segment already has modules, up to its power limit. */
export function fill(seg: FieldSegment, others: FieldSegment[], k: Keepouts, generate: Generate): Panel[] {
  const box = boxOf(seg.polygon), taken = others.filter((o) => o.id !== seg.id && o.visible !== false).flatMap((o) => o.panels.filter((p) => hits(p, box)));
  const made = generate(seg, k.obstacles, k.walkways);
  return (taken.length ? made.filter((p) => !taken.some((t) => hits(p, t))) : made).slice(0, roomFor(seg));
}
/** Whether the modules are still exactly what the filler would lay. */
export const isUntouched = (seg: FieldSegment, others: FieldSegment[], k: Keepouts, generate: Generate) => sameModules(seg.panels, fill(seg, others, k, generate))
  // Filled before the survey said where the purlins are.
  || (hasAisles(seg) && sameModules(seg.panels, fill({ ...seg, noPurlins: true }, others, k, generate)));
const SHAPE = ["orientation", "gap", "setback", "moduleWidth", "moduleHeight", "tableRows", "rowSpacing", "groupCols", "colSpacing", "blockXMm", "blockYMm", "aisleXMm", "aisleYMm", "blockString", "rotation"] as const;
const sameScale = (a: FieldSegment, b: FieldSegment) => { const p = planScale(a), q = planScale(b); return Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6; };
const sameModules = (a: Panel[], b: Panel[]) => a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i].x) < 1 && Math.abs(p.y - b[i].y) < 1 && Math.abs(p.w - b[i].w) < 1 && Math.abs(p.h - b[i].h) < 1 && (p.rot ?? 0) === (b[i].rot ?? 0));

/**
 * The modules of a segment after it or a keepout changed. A segment as the filler left it is filled again.
 * One somebody edited by hand keeps those edits: it moves as a whole, loses what a keepout now covers, and
 * otherwise stays as it is (`kept`), for the person to refill.
 */
export function follow(before: FieldSegment, after: FieldSegment, others: FieldSegment[], was: Keepouts, now: Keepouts, generate: Generate): { segment: FieldSegment; kept: boolean } {
  // Emptied by a person it stays empty; empty because nothing fitted, it is filled once something fits.
  if (!before.panels.length && fill(before, others, was, generate).length) return { segment: after, kept: false };
  const d = { x: after.polygon[0].x - before.polygon[0].x, y: after.polygon[0].y - before.polygon[0].y };
  const moved = after.polygon.length === before.polygon.length && after.polygon.every((p, i) => p.x - before.polygon[i].x === d.x && p.y - before.polygon[i].y === d.y);
  const sameShape = moved && SHAPE.every((key) => (before[key] ?? null) === (after[key] ?? null)) && before.service?.mm === after.service?.mm && before.service?.dir === after.service?.dir && String(before.edgeSetbacks ?? "") === String(after.edgeSetbacks ?? "") && roomFor(before) === roomFor(after) && sameScale(before, after), still = sameShape && !d.x && !d.y;
  const sameKeep = was.obstacles === now.obstacles && was.walkways === now.walkways;
  if (still && sameKeep) return { segment: after, kept: false };
  if (isUntouched(before, others, was, generate)) return { segment: { ...after, panels: fill(after, others, now, generate) }, kept: false };
  if (!sameShape) return { segment: after, kept: true };
  // Moved onto another segment, the modules that would lie on top of its modules go too.
  const block: TurnedBox[] = [...now.obstacles, ...now.walkways, ...(still ? [] : others.filter((o) => o.id !== after.id && o.visible !== false).flatMap((o) => o.panels))];
  const panels = before.panels.map((p) => (still ? p : { ...p, x: p.x + d.x, y: p.y + d.y })).filter((p) => !block.some((b) => blocks(b, p, 1)));
  return { segment: { ...after, panels: still && panels.length === before.panels.length ? before.panels : panels }, kept: false };
}
/** Moves segments together. What moves along is no obstacle, so nothing is lost where one lands on the old place of another. */
export function moveTogether(list: FieldSegment[], ids: ReadonlySet<string>, d: Pt, k: Keepouts, generate: Generate): FieldSegment[] {
  const still = list.filter((s) => !ids.has(s.id));
  return renumber(list.map((s) => (ids.has(s.id) ? follow(s, { ...s, polygon: moveBy(s.polygon, d.x, d.y) }, still, k, k, generate).segment : s)));
}

/** Module numbers must differ over the whole layout. */
export function renumber(list: FieldSegment[]): FieldSegment[] {
  const seen = new Set<number>();
  let top = 0;
  for (const s of list) for (const p of s.panels) if (p.id > top) top = p.id;
  return list.map((s) => {
    let changed = false;
    const panels = s.panels.map((p) => { if (!seen.has(p.id)) { seen.add(p.id); return p; } changed = true; const id = ++top; seen.add(id); return { ...p, id }; });
    return changed ? { ...s, panels } : s;
  });
}

// The draft under the drawing --------------------------------------------------------------------
const turn = (p: Pt, c: Pt, deg: number): Pt => { const r = (deg * Math.PI) / 180, x = p.x - c.x, y = p.y - c.y; return { x: c.x + x * Math.cos(r) - y * Math.sin(r), y: c.y + x * Math.sin(r) + y * Math.cos(r) }; };
/** How far the line a-b is from level or plumb, in degrees between -45 and 45. */
export const tiltOf = (a: Pt, b: Pt): number => { const d = (((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 90 + 90) % 90; return d > 45 ? d - 90 : d; };
/** Sizes the draft so a-b is `length`, and if asked turns it so a-b is level or plumb. Point a stays where it is. */
export function calibrate(o: Overlay, a: Pt, b: Pt, length: number, straight: boolean): Overlay {
  const k = length / dist(a, b), deg = straight ? -tiltOf(a, b) : 0, c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
  const v = turn({ x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k }, a, deg), w = o.w * k, h = o.h * k;
  return { ...o, x: Math.round(v.x - w / 2), y: Math.round(v.y - h / 2), w: Math.round(w), h: Math.round(h), rot: Number((((o.rot ?? 0) + deg) % 360).toFixed(3)) };
}
/** The upright box around a draft that may be turned. */
export function overlayBox(o: Overlay) {
  const r = ((o.rot ?? 0) * Math.PI) / 180, w = Math.abs(o.w * Math.cos(r)) + Math.abs(o.h * Math.sin(r)), h = Math.abs(o.w * Math.sin(r)) + Math.abs(o.h * Math.cos(r));
  return { x: o.x + o.w / 2 - w / 2, y: o.y + o.h / 2 - h / 2, w, h };
}
/** Where the corners of a CAD draft lie on the canvas. */
export function draftCorners(o: Overlay | undefined | null): Pt[] {
  if (!o?.visible || !o.corners) return [];
  const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
  return o.corners.map(([u, v]) => turn({ x: o.x + u * o.w, y: o.y + v * o.h }, c, o.rot ?? 0));
}
/** Gives edge `i` a typed length. A square corner at its end stays square, so a rectangle stays a rectangle. */
export function setEdge(p: Pt[], i: number, length: number): Pt[] {
  const n = p.length, a = p[i], j = (i + 1) % n, b = p[j], k = (j + 1) % n, c = p[k], was = dist(a, b), d = length - was, ux = (b.x - a.x) / was, uy = (b.y - a.y) / was;
  const square = n > 3 && Math.abs(ux * (c.x - b.x) + uy * (c.y - b.y)) / (dist(b, c) || 1) < 0.02;
  return p.map((q, m) => (m === j || (square && m === k) ? round({ x: q.x + ux * d, y: q.y + uy * d }) : q));
}
export const moveBy = (p: Pt[], dx: number, dy: number): Pt[] => p.map((q) => ({ x: Math.round(q.x + dx), y: Math.round(q.y + dy) }));
/** Where on an outline a click fell: the edge it is nearest to. */
export function nearestEdge(p: Pt[], at: Pt): { edge: number; at: Pt; off: number } {
  let best = { edge: 0, at: p[0], off: Infinity };
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = l2 ? Math.max(0, Math.min(1, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / l2)) : 0;
    const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, off = dist(at, q);
    if (off < best.off) best = { edge: i, at: round(q), off };
  });
  return best;
}
