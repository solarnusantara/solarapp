// Where an underlay lies on the canvas, what is under the pointer on it, and what it becomes when taken over.
import { alignment } from "../draw/edit";
import { apply } from "../draw/geom";
import type { Overlay } from "../../pv/overlayModel";
import { nearestOn, type Curve } from "../draw/geom";
import { newId, type Layer, type Obj, type Pt } from "../draw/model";
import { Index, SNAPS, type Hit, type SnapKind, type Under } from "../draw/snap";
import type { Geom, GeomPath } from "./geom";

export interface Placed { o: Overlay; g: Geom }
/** Grid to canvas millimetres, as the six numbers of a canvas transform. */
export type Place = [number, number, number, number, number, number];
export function placeOf(o: Overlay, g: { w: number; h: number }): Place {
  const r = ((o.rot ?? 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), sx = o.w / g.w, sy = o.h / g.h, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  return [cos * sx, sin * sx, -sin * sy, cos * sy, cx - (cos * o.w - sin * o.h) / 2, cy - (sin * o.w + cos * o.h) / 2];
}
/** An underlay moved and turned so that `p` on it comes to `q`; with `fit` also sized so both pairs meet. */
export function alignOverlay(o: Overlay, p: [Pt, Pt], q: [Pt, Pt], fit: boolean): Overlay | { why: string } {
  const a = alignment(p, q);
  if ("why" in a) return a;
  const k = fit ? a.k : 1, at = apply(a.move, { x: o.x + o.w / 2, y: o.y + o.h / 2 });
  const cx = q[0].x + (at.x - q[0].x) * k, cy = q[0].y + (at.y - q[0].y) * k, w = o.w * k, h = o.h * k, rot = ((o.rot ?? 0) + a.deg) % 360;
  return { ...o, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h), rot: Math.abs(rot) > 1e-6 ? Math.round(rot * 1e4) / 1e4 : undefined };
}
export const toCanvas = (m: Place, x: number, y: number): Pt => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export function toGrid(m: Place, p: Pt): Pt {
  const det = m[0] * m[3] - m[1] * m[2], x = p.x - m[4], y = p.y - m[5];
  return { x: (m[3] * x - m[2] * y) / det, y: (m[0] * y - m[1] * x) / det };
}
export const hiddenLayers = (o: Overlay, g: Geom): boolean[] => { const off = new Set(o.off); return g.layers.map((l) => off.has(l)); };

// The index ----------------------------------------------------------------------------------------
const CELLS = 256;
interface Grid { size: number; cells: Map<number, number[]>; wide: number[]; seg: Int32Array; /** Path of each segment. */ of: Int32Array; rounds: number[] }
const grids = new WeakMap<Geom, Grid>();
const span = (a: number, b: number, size: number): [number, number] => [Math.floor(Math.min(a, b) / size), Math.floor(Math.max(a, b) / size)];

/** Built once per file, when the pointer first needs it. */
export function gridOf(g: Geom): Grid {
  let grid = grids.get(g);
  if (grid) return grid;
  const size = Math.max(g.w, g.h) / CELLS, count = g.paths.reduce((n, p) => n + (p.round ? 0 : p.p.length / 2 - 1), 0);
  const seg = new Int32Array(count * 4), of = new Int32Array(count), cells = new Map<number, number[]>(), wide: number[] = [], rounds: number[] = [];
  let s = 0;
  g.paths.forEach((path, i) => {
    if (path.round) { rounds.push(i); return; }
    for (let j = 0; j + 3 < path.p.length; j += 2, s++) {
      seg.set(path.p.subarray(j, j + 4), 4 * s); of[s] = i;
      const [x0, x1] = span(seg[4 * s], seg[4 * s + 2], size), [y0, y1] = span(seg[4 * s + 1], seg[4 * s + 3], size);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { wide.push(s); continue; }
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 100003 + y, l = cells.get(k); if (l) l.push(s); else cells.set(k, [s]); }
    }
  });
  grids.set(g, (grid = { size, cells, wide, seg, of, rounds }));
  return grid;
}

/** The arc a flattened circle or arc stands for, in canvas millimetres. */
export function roundCurve(path: GeomPath, m: Place): Extract<Curve, { k: "c" }> {
  const [x, y, r] = path.round!, c = toCanvas(m, x, y), n = path.p.length;
  const angle = (i: number) => { const p = toCanvas(m, path.p[i], path.p[i + 1]); return (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI; };
  let sweep = 0, was = angle(0);
  for (let i = 2; i < n; i += 2) { const a = angle(i); sweep += ((((a - was + 180) % 360) + 360) % 360) - 180; was = a; }
  const radius = r * Math.hypot(m[0], m[1]);
  if (Math.abs(sweep) > 359) return { k: "c", c, r: radius, a0: 0, sweep: 360 };
  return { k: "c", c, r: radius, a0: (((sweep < 0 ? was : angle(0)) % 360) + 360) % 360, sweep: Math.abs(sweep) };
}

export interface Near { path: number; c: Curve; d: number }
/** Lines of one underlay passing within `tol` of a point; circles also when the point is at their centre. */
export function nearLines({ o, g }: Placed, p: Pt, tol: number): Near[] {
  const m = placeOf(o, g), hidden = hiddenLayers(o, g), grid = gridOf(g), q = toGrid(m, p), reach = tol / Math.hypot(m[0], m[1]);
  const out: Near[] = [], seen = new Set<number>();
  const look = (s: number) => {
    if (seen.has(s)) return;
    seen.add(s);
    const i = grid.of[s];
    if (hidden[g.paths[i].l]) return;
    const a = grid.seg[4 * s], b = grid.seg[4 * s + 1], x = grid.seg[4 * s + 2], y = grid.seg[4 * s + 3];
    // Cheap rejection before the distance.
    if (q.x < Math.min(a, x) - reach || q.x > Math.max(a, x) + reach || q.y < Math.min(b, y) - reach || q.y > Math.max(b, y) + reach) return;
    const c: Curve = { k: "s", a: toCanvas(m, a, b), b: toCanvas(m, x, y) }, at = nearestOn(c, p), d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d <= tol) out.push({ path: i, c, d });
  };
  grid.wide.forEach(look);
  const [x0, x1] = span(q.x - reach, q.x + reach, grid.size), [y0, y1] = span(q.y - reach, q.y + reach, grid.size);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > grid.cells.size) for (const l of grid.cells.values()) l.forEach(look);
  else for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) grid.cells.get(x * 100003 + y)?.forEach(look);
  for (const i of grid.rounds) {
    if (hidden[g.paths[i].l]) continue;
    const c = roundCurve(g.paths[i], m), at = nearestOn(c, p), d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d <= tol || Math.hypot(c.c.x - p.x, c.c.y - p.y) <= tol) out.push({ path: i, c, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** What the drawing tools can land on: every visible underlay. */
export const underOf = (list: Placed[]): Under => (p, tol) => list.flatMap((u) => (u.o.visible ? nearLines(u, p, tol) : [])).sort((a, b) => a.d - b.d).slice(0, 24).map((n) => n.c);

const nothing = new Index({ drawObjects: {}, drawLayers: {}, drawBlocks: {}, drawStyles: {}, segments: [], obstacles: [], walkways: [], modules: [], north: 0 });
const ALL: ReadonlySet<SnapKind> = new Set(SNAPS.map((s) => s[0]));
/** The object snap of the drawing tools, over underlays alone. */
export function snapUnder(under: Under, p: Pt, tol: number, from?: Pt, on: ReadonlySet<SnapKind> = ALL): Hit | null {
  nothing.under = under;
  return nothing.snap(p, tol, on, from);
}

// Picking and taking over --------------------------------------------------------------------------
/** `p12` is a line, `t3` a text. */
export type Key = `p${number}` | `t${number}`;

export function pickAt(u: Placed, p: Pt, tol: number): Key | null {
  const m = placeOf(u.o, u.g), hidden = hiddenLayers(u.o, u.g), q = toGrid(m, p), s = Math.hypot(m[0], m[1]);
  for (let i = u.g.texts.length - 1; i >= 0; i--) {
    const t = u.g.texts[i];
    if (hidden[t.l]) continue;
    const a = (-t.rot * Math.PI) / 180, x = (q.x - t.x) * Math.cos(a) - (q.y - t.y) * Math.sin(a), y = (q.x - t.x) * Math.sin(a) + (q.y - t.y) * Math.cos(a), w = t.t.length * t.h * 0.85;
    if (x >= -t.ax * w && x <= (1 - t.ax) * w && y <= t.ay * t.h + tol / s / 2 && y >= t.ay * t.h - t.h - tol / s / 2) return `t${i}`;
  }
  const hit = nearLines(u, p, tol).find((n) => n.d <= tol);
  return hit ? `p${hit.path}` : null;
}

/** As in CAD: dragged to the right takes what lies wholly inside, to the left all it touches. */
export function pickBox(u: Placed, from: Pt, to: Pt): Key[] {
  const m = placeOf(u.o, u.g), hidden = hiddenLayers(u.o, u.g), crossing = to.x < from.x;
  const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), y0 = Math.min(from.y, to.y), y1 = Math.max(from.y, to.y);
  const has = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const out: Key[] = [];
  u.g.paths.forEach((path, i) => {
    if (hidden[path.l]) return;
    let all = true, any = false, px = 0, py = 0;
    for (let j = 0; j < path.p.length; j += 2) {
      const x = m[0] * path.p[j] + m[2] * path.p[j + 1] + m[4], y = m[1] * path.p[j] + m[3] * path.p[j + 1] + m[5];
      if (has(x, y)) any = true; else all = false;
      // A line can cross the box with neither end inside it.
      if (crossing && !any && j && cuts(px, py, x, y, x0, y0, x1, y1)) any = true;
      if (crossing ? any : !all) break;
      px = x; py = y;
    }
    if (crossing ? any : all) out.push(`p${i}`);
  });
  u.g.texts.forEach((t, i) => { const p = toCanvas(m, t.x, t.y); if (!hidden[t.l] && has(p.x, p.y)) out.push(`t${i}`); });
  return out;
}
function cuts(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number): boolean {
  let lo = 0, hi = 1;
  for (const [p, q] of [[ax - bx, ax - x0], [bx - ax, x1 - ax], [ay - by, ay - y0], [by - ay, y1 - ay]]) {
    if (!p) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
  }
  return lo <= hi;
}

/** Drawing objects are kept in the shared document, so one take stays modest. */
export const MAX_TAKE = 3000;
/** For text whose size the file does not tell, mm on paper. */
const TEXT_H = 2.5;
/** The layout DXF is written at 1:100: this many real millimetres to one of paper. */
const PLOT = 100;

/** The picked lines and texts as ordinary drawing objects, on layers named after the file's own. */
export function takeOver(u: Placed, keys: Iterable<Key>, layers: Layer[]): { objects: Record<string, Obj>; layers: Record<string, Layer> } {
  const m = placeOf(u.o, u.g), objects: Record<string, Obj> = {}, added: Record<string, Layer> = {};
  const byName = new Map(layers.map((l) => [l.name.toLowerCase(), l.id]));
  const layer = (i: number) => {
    const name = (u.g.layers[i] || "0").slice(0, 40), known = byName.get(name.toLowerCase());
    if (known) return known;
    const id = newId("l");
    byName.set(name.toLowerCase(), id);
    added[id] = { id, name, color: 7, line: "solid", visible: true, locked: false };
    return id;
  };
  /** Paper millimetres of a letter: its size on a PDF page, or its real size in a CAD drawing at 1:100. */
  const height = (h: number) => { const mm = h * (u.g.mm ?? (u.g.drawn ? u.o.w / u.g.w / PLOT : 0)); return Math.round(mm * 100) / 100 || mm || TEXT_H; };
  const round = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
  for (const key of keys) {
    const i = Number(key.slice(1)), id = newId();
    if (key[0] === "t") {
      const t = u.g.texts[i];
      if (t) objects[id] = { id, layer: layer(t.l), t: "text", at: round(toCanvas(m, t.x, t.y)), text: t.t, h: height(t.h),
        // Sized on the roof like the lines taken with it, so lines of lettering keep their spacing at every sheet scale.
        ...(t.h > 0 && { rh: Math.round(t.h * (u.o.w / u.g.w) * 100) / 100 }), ...(Math.abs(t.rot + (u.o.rot ?? 0)) > 0.05 && { rot: Number((t.rot + (u.o.rot ?? 0)).toFixed(2)) }) };
      continue;
    }
    const path = u.g.paths[i];
    if (!path) continue;
    if (path.round) {
      const c = roundCurve(path, m);
      if (c.r >= 1) objects[id] = c.sweep >= 360 ? { id, layer: layer(path.l), t: "circle", c: round(c.c), r: Math.round(c.r) } : { id, layer: layer(path.l), t: "arc", c: round(c.c), r: Math.round(c.r), a0: c.a0, sweep: c.sweep };
      continue;
    }
    const pts: Pt[] = [];
    for (let j = 0; j < path.p.length; j += 2) {
      const p = round(toCanvas(m, path.p[j], path.p[j + 1])), last = pts[pts.length - 1];
      if (!last || last.x !== p.x || last.y !== p.y) pts.push(p);
    }
    const closed = pts.length > 3 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y;
    if (closed) pts.pop();
    if (pts.length >= 2) objects[id] = { id, layer: layer(path.l), t: "line", pts, ...(closed && { closed }) };
  }
  return { objects, layers: added };
}

/** Lines to mark, as SVG path data in canvas millimetres. */
export function outlineD(u: Placed, keys: Iterable<Key>, limit = MAX_TAKE): string {
  const m = placeOf(u.o, u.g);
  let out = "", n = 0;
  for (const key of keys) {
    if (++n > limit) break;
    const i = Number(key.slice(1));
    if (key[0] === "t") {
      const t = u.g.texts[i];
      if (!t) continue;
      const a = (t.rot * Math.PI) / 180, w = t.t.length * t.h * 0.85, a0 = toCanvas(m, t.x - t.ax * w * Math.cos(a), t.y - t.ax * w * Math.sin(a)), b = toCanvas(m, t.x + (1 - t.ax) * w * Math.cos(a), t.y + (1 - t.ax) * w * Math.sin(a));
      out += `M${Math.round(a0.x)} ${Math.round(a0.y)}L${Math.round(b.x)} ${Math.round(b.y)}`;
      continue;
    }
    const p = u.g.paths[i]?.p;
    if (p) for (let j = 0; j < p.length; j += 2) { const q = toCanvas(m, p[j], p[j + 1]); out += `${j ? "L" : "M"}${Math.round(q.x)} ${Math.round(q.y)}`; }
  }
  return out;
}
