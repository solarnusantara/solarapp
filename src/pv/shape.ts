// Obstacles that are not a plain rectangle, the free strip kept around one, and a setback of its own per roof edge.
// The box x, y, w, h stays what every other part of the program reads; a shape lies inside it, so moving and
// resizing the box moves the shape with it.
import { corners, covers, overlap, type TurnedBox } from "./turned";

export interface Pt { x: number; y: number }
export interface Shaped extends TurnedBox {
  shape?: "circle" | "polygon";
  /** Corners of a free shape, as fractions of the box from its top left. */
  pts?: Array<{ u: number; v: number }>;
  /** Free strip around it where no module may stand, mm. */
  clearMm?: number;
}

const freeform = (o: Shaped) => o.shape === "polygon" && Array.isArray(o.pts) && o.pts.length > 2 && o.pts.every((p) => Number.isFinite(p?.u) && Number.isFinite(p?.v));
export const radiusOf = (o: Shaped): number => Math.max(o.w, o.h) / 2;
const RING = 48;
/** Its edge as drawn: canvas millimetres. */
export function outlineOf(o: Shaped): Pt[] {
  if (o.shape === "circle") {
    const r = radiusOf(o), x = o.x + o.w / 2, y = o.y + o.h / 2;
    return Array.from({ length: RING }, (_, i) => ({ x: x + r * Math.cos((i / RING) * 2 * Math.PI), y: y + r * Math.sin((i / RING) * 2 * Math.PI) }));
  }
  return freeform(o) ? o.pts!.map((p) => ({ x: o.x + p.u * o.w, y: o.y + p.v * o.h })) : corners(o);
}
/** The line `by` mm outside a shape, corners mitred (a sharp one is cut off at twice the distance). Drawing only. */
export function grow(p: Pt[], by: number): Pt[] {
  const n = p.length, area = p.reduce((s, a, i) => s + a.x * p[(i + 1) % n].y - p[(i + 1) % n].x * a.y, 0), turn = area > 0 ? 1 : -1;
  const out = p.map((a, i) => { const b = p[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: ((b.y - a.y) / len) * turn, y: (-(b.x - a.x) / len) * turn }; });
  return p.map((a, i) => { const u = out[(i - 1 + n) % n], v = out[i], k = by / Math.max(0.5, 1 + u.x * v.x + u.y * v.y); return { x: a.x + (u.x + v.x) * k, y: a.y + (u.y + v.y) * k }; });
}
/** A free shape from corners somebody drew. */
export function shapeFrom(points: Pt[]): { x: number; y: number; w: number; h: number; shape: "polygon"; pts: Array<{ u: number; v: number }> } {
  const x = Math.min(...points.map((p) => p.x)), y = Math.min(...points.map((p) => p.y)), w = Math.max(1, Math.max(...points.map((p) => p.x)) - x), h = Math.max(1, Math.max(...points.map((p) => p.y)) - y);
  const r = (v: number) => Math.round(v * 10000) / 10000;
  return { x, y, w, h, shape: "polygon", pts: points.map((p) => ({ u: r((p.x - x) / w), v: r((p.y - y) / h) })) };
}

const toSegment = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const side = (a: Pt, b: Pt, p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
function holds(poly: Pt[], p: Pt): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
}
/** Shortest distance between two polygons; 0 when they overlap or touch. */
export function gapBetween(a: Pt[], b: Pt[]): number {
  if (a.some((p) => holds(b, p)) || b.some((p) => holds(a, p))) return 0;
  let best = Infinity;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p = a[i], q = a[(i + 1) % a.length], r = b[j], s = b[(j + 1) % b.length];
    if (cross(p, q, r, s)) return 0;
    best = Math.min(best, toSegment(p, r, s), toSegment(q, r, s), toSegment(r, p, q), toSegment(s, p, q));
  }
  return best;
}

/** Whether a module stands on an obstacle or inside its free strip. A plain rectangle without one is judged as it always was. */
export function blocks(o: Shaped, module: TurnedBox, slack = 0): boolean {
  const clear = o.clearMm! > 0 ? o.clearMm! : 0;
  if (!clear && o.shape !== "circle" && !freeform(o)) return overlap(module, o, slack);
  const reach = clear + slack;
  // Far apart is decided from the boxes alone, which keeps a few thousand modules quick.
  const far = o.shape === "circle" ? Math.max(0, radiusOf(o) - Math.min(o.w, o.h) / 2) : 0, m = Math.hypot(module.w, module.h) / 2 + clear + far;
  const cx = module.x + module.w / 2, cy = module.y + module.h / 2;
  if (cx < o.x - m || cx > o.x + o.w + m || cy < o.y - m || cy > o.y + o.h + m) return false;
  const box = corners(module);
  if (o.shape === "circle") {
    const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
    if (covers(module, c)) return true;
    return Math.min(...box.map((p, i) => toSegment(c, p, box[(i + 1) % 4]))) < radiusOf(o) + clear - slack - 0.5;
  }
  // Flush against the edge of the strip is allowed, as it is against a plain rectangle.
  const d = gapBetween(box, outlineOf(o));
  return clear ? d < clear - 0.5 - slack : d === 0 && reach >= 0 && overlapsPolygon(box, outlineOf(o));
}
/** Overlap with area, not a mere touch: a point just inside the module lies inside the shape, or edges cross. */
function overlapsPolygon(box: Pt[], poly: Pt[]): boolean {
  const c = { x: (box[0].x + box[2].x) / 2, y: (box[0].y + box[2].y) / 2 }, inner = box.map((p) => ({ x: p.x + Math.sign(c.x - p.x) * 0.5, y: p.y + Math.sign(c.y - p.y) * 0.5 }));
  return inner.some((p) => holds(poly, p)) || poly.some((p) => holds(inner, p)) || inner.some((p, i) => poly.some((q, j) => cross(p, inner[(i + 1) % 4], q, poly[(j + 1) % poly.length])));
}

/**
 * The setback of each edge, edge i running from corner i to the next. A list that no longer matches the corners
 * (a corner was added or removed) falls back to the widest value on every edge: modules never move closer to an
 * edge than somebody asked for.
 */
export function setbackOf(seg: { polygon?: Pt[]; setback: number; edgeSetbacks?: Array<number | null> }): number | number[] {
  const list = seg.edgeSetbacks;
  if (!Array.isArray(list) || !list.some((v) => Number.isFinite(v))) return seg.setback;
  const each = list.map((v) => (Number.isFinite(v) && (v as number) >= 0 ? (v as number) : seg.setback));
  return list.length === seg.polygon?.length ? each : Math.max(seg.setback, ...each);
}
export const staleEdges = (seg: { polygon?: Pt[]; edgeSetbacks?: Array<number | null> }): boolean => !!seg.edgeSetbacks?.some((v) => Number.isFinite(v)) && seg.edgeSetbacks.length !== seg.polygon?.length;
