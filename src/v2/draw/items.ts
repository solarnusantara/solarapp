// One view of everything that can be picked and snapped to, drawn or not: its curves and its key points.
import { outlineOf as edgeOf } from "../../pv/shape";
import { angleOf, dist, inArc, lerp, norm360, onCircle, apply, signedArea, type Curve, type Move } from "./geom";
import { layerOf, type Anchor, type Block, type Drawing, type Obj, type Pt, type Ref, type World } from "./model";
import { symbolOf } from "./symbols";
import { curved, flatten, midOf, sides } from "./arcs";
import { dimLook, dimText } from "./looks";

export interface Vertex { pts: Pt[]; closed: boolean }
export const circlePts = (c: Pt, r: number, a0 = 0, sweep = 360): Pt[] => { const n = Math.max(2, Math.ceil(sweep / 3)); return Array.from({ length: sweep >= 360 ? n : n + 1 }, (_, i) => onCircle(c, r, a0 + (sweep * i) / n)); };

export function objectOf(w: World, ref: Ref): Obj | null { return ref.k === "o" ? (w.drawObjects[ref.id] ?? null) : null; }
/** The outline of a segment, obstacle or walkway. */
export function outlineOf(w: World, ref: Ref): Pt[] | null {
  if (ref.k === "s") return w.segments.find((s) => s.id === ref.id)?.polygon ?? null;
  const box = ref.k === "b" ? w.obstacles.find((o) => String(o.id) === ref.id) : ref.k === "w" ? w.walkways.find((o) => o.id === ref.id) : null;
  return box ? edgeOf(box) : null;
}

export const blockOf = (d: Drawing, id: string): Block | null => d.drawBlocks[id] ?? symbolOf(id);
/** A point of a block at its place. */
export const insertMove = (o: Extract<Obj, { t: "insert" }>): Move => {
  const r = (o.rot * Math.PI) / 180, c = Math.cos(r) * o.scale, s = Math.sin(r) * o.scale, f = o.flip ? -1 : 1;
  return { a: c * f, b: s * f, c: -s, d: c, e: o.at.x, f: o.at.y };
};

/** Vertices of a shape that has them: line, hatch, segment, obstacle, walkway. */
export function verticesOf(w: World, ref: Ref): Vertex | null {
  if (ref.k !== "o") { const p = outlineOf(w, ref); return p && { pts: p, closed: true }; }
  const o = w.drawObjects[ref.id];
  if (o?.t === "line") return { pts: o.pts, closed: !!o.closed };
  if (o?.t === "wipe") return { pts: o.pts, closed: true };
  if (o?.t === "hatch") return { pts: hatchRing(w, o), closed: true };
  return null;
}
export function hatchRing(w: World, o: Extract<Obj, { t: "hatch" }>): Pt[] {
  if (!o.of) return o.pts;
  const src = objectOf(w, o.of);
  if (src?.t === "circle") return circlePts(src.c, src.r);
  if (src?.t === "line") return src.closed ? flatten(src.pts, true, src.bulge) : o.pts;
  return outlineOf(w, o.of) ?? o.pts;
}

const segs = (pts: Pt[], closed: boolean): Curve[] => pts.slice(0, closed ? pts.length : -1).map((a, i) => ({ k: "s", a, b: pts[(i + 1) % pts.length] }));

/** Curves of one drawn object; text is picked by its box, not by curves. */
export function curvesOfObj(o: Obj, w: World, depth = 0): Curve[] {
  switch (o.t) {
    case "line": return sides(o.pts, o.closed, o.bulge);
    case "wipe": return segs(o.pts, true);
    case "circle": return [{ k: "c", c: o.c, r: o.r, a0: 0, sweep: 360 }];
    case "arc": return [{ k: "c", c: o.c, r: o.r, a0: o.a0, sweep: o.sweep }];
    case "hatch": return segs(hatchRing(w, o), true);
    case "leader": return segs(o.pts.map((a) => anchorAt(a, w)), false);
    case "dim": { const g = dimGeom(o, w); return [...g.lines.flatMap((l) => segs(l, false)), ...(g.arc ? [g.arc] : [])]; }
    case "insert": {
      const b = blockOf(w, o.block);
      if (!b || depth > 2) return [];
      const m = insertMove(o);
      return b.objects.flatMap((x) => curvesOfObj(x, w, depth + 1)).map((c) => (c.k === "s" ? { k: "s", a: apply(m, c.a), b: apply(m, c.b) } : movedArc(c, m, o.scale)));
    }
    // Writing and tables are picked by their boxes, which depend on the zoom.
    case "text": case "table": return [];
  }
}
function movedArc(c: Extract<Curve, { k: "c" }>, m: Move, scale: number): Curve {
  const centre = apply(m, c.c), p = angleOf(centre, apply(m, onCircle(c.c, c.r, c.a0))), q = angleOf(centre, apply(m, onCircle(c.c, c.r, c.a0 + c.sweep)));
  return { k: "c", c: centre, r: c.r * scale, a0: c.sweep >= 360 ? 0 : m.a * m.d - m.b * m.c < 0 ? q : p, sweep: c.sweep };
}

/** The point a key index of an object stands for now, or null when the object is gone. */
export function keyPoint(w: World, ref: Ref, i: number): Pt | null {
  const o = objectOf(w, ref);
  if (o?.t === "circle") return i === -1 ? o.c : i >= 0 && i < 4 ? onCircle(o.c, o.r, i * 90) : null;
  if (o?.t === "arc") return i === -1 ? o.c : i === 0 ? onCircle(o.c, o.r, o.a0) : i === 1 ? onCircle(o.c, o.r, o.a0 + o.sweep) : i === 0.5 ? onCircle(o.c, o.r, o.a0 + o.sweep / 2) : null;
  const v = verticesOf(w, ref);
  if (!v) return null;
  const a = v.pts[Math.floor(i)], b = v.pts[(Math.floor(i) + 1) % v.pts.length];
  return a ? (i % 1 ? (o?.t === "line" && i % 1 === 0.5 ? midOf(a, b, o.bulge?.[Math.floor(i)]) : lerp(a, b, i % 1)) : a) : null;
}
/** Where an anchor is: on its object while that exists, else where it was left. */
export const anchorAt = (a: Anchor, w: World): Pt => (a.ref && keyPoint(w, a.ref, a.i ?? 0)) || { x: a.x, y: a.y };

export interface DimGeom { lines: Pt[][]; arc?: Extract<Curve, { k: "c" }>; ticks: Array<[Pt, Pt]>; textAt: Pt; /** Value in mm, or degrees for an angle. */ value: number; text: string; /** Direction of the writing, degrees. */ rot: number }
const readable = (deg: number) => { const d = norm360(deg); return d > 90 && d <= 270 ? d - 180 : d > 270 ? d - 360 : d; };
export function dimGeom(o: Extract<Obj, { t: "dim" }>, w: World): DimGeom {
  const look = dimLook(o, w), g = measured(o, w);
  // A number the person dragged stays where it was put.
  return { ...g, text: dimText(o.mode, g.value, look), ...(o.textAt && { textAt: o.textAt }) };
}
function measured(o: Extract<Obj, { t: "dim" }>, w: World): Omit<DimGeom, "text"> {
  const a = anchorAt(o.a, w), b = anchorAt(o.b, w);
  if (o.mode === "radius") {
    // The line keeps the direction the person chose and follows the radius.
    const obj = o.b.ref && objectOf(w, o.b.ref), r = obj && (obj.t === "circle" || obj.t === "arc") ? obj.r : dist(a, b), c = obj && (obj.t === "circle" || obj.t === "arc") ? obj.c : a;
    const deg = angleOf(c, o.at), tip = onCircle(c, r, deg), far = dist(c, o.at) > r ? o.at : tip;
    return { lines: [[c, far]], ticks: [[tip, c]], textAt: lerp(c, far, far === tip ? 0.5 : 0.85), value: r, rot: readable(deg) };
  }
  if (o.mode === "angle") {
    const c = anchorAt(o.c!, w), r = Math.max(dist(a, o.at), 1);
    let from = angleOf(a, b), sweep = norm360(angleOf(a, c) - from);
    // The dimension reads on the side of the corner where its arc was put.
    if (!inArc(from, sweep, angleOf(a, o.at))) { from = angleOf(a, c); sweep = 360 - sweep; }
    const mid = from + sweep / 2;
    return { lines: [[a, onCircle(a, r * 1.08, from)], [a, onCircle(a, r * 1.08, from + sweep)]], arc: { k: "c", c: a, r, a0: from, sweep }, ticks: [], textAt: onCircle(a, r, mid), value: sweep, rot: readable(mid + 90) };
  }
  let p: Pt, q: Pt;
  if (o.mode === "x") { p = { x: a.x, y: o.at.y }; q = { x: b.x, y: o.at.y }; }
  else if (o.mode === "y") { p = { x: o.at.x, y: a.y }; q = { x: o.at.x, y: b.y }; }
  else {
    const l = dist(a, b) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, h = (o.at.x - a.x) * nx + (o.at.y - a.y) * ny;
    p = { x: a.x + nx * h, y: a.y + ny * h }; q = { x: b.x + nx * h, y: b.y + ny * h };
  }
  const value = dist(p, q);
  return { lines: [[a, p], [p, q], [b, q]], ticks: [[p, q], [q, p]], textAt: lerp(p, q, 0.5), value, rot: readable(value ? angleOf(p, q) : 0) };
}

/** Whether a reference can be seen at all, and whether it may be changed. */
export function stateOf(w: World, ref: Ref): { shown: boolean; locked: boolean } {
  if (ref.k === "o") { const o = w.drawObjects[ref.id], l = o && layerOf(w, o.layer); return { shown: !!o && l!.visible, locked: !!l?.locked }; }
  const x = ref.k === "s" ? w.segments.find((s) => s.id === ref.id) : ref.k === "b" ? w.obstacles.find((o) => String(o.id) === ref.id) : w.walkways.find((o) => o.id === ref.id);
  return { shown: !!x && x.visible !== false, locked: false };
}
/** Everything visible that can be picked. */
export function allRefs(w: World): Ref[] {
  return [
    ...w.segments.filter((s) => s.visible !== false).map((s): Ref => ({ k: "s", id: s.id })),
    ...w.walkways.filter((o) => o.visible !== false).map((o): Ref => ({ k: "w", id: o.id })),
    ...w.obstacles.filter((o) => o.visible !== false).map((o): Ref => ({ k: "b", id: String(o.id) })),
    ...Object.values(w.drawObjects).filter((o) => layerOf(w, o.layer).visible).map((o): Ref => ({ k: "o", id: o.id })),
  ];
}
export function curvesOf(w: World, ref: Ref): Curve[] {
  if (ref.k === "o") { const o = w.drawObjects[ref.id]; return o ? curvesOfObj(o, w) : []; }
  const p = outlineOf(w, ref);
  return p ? segs(p, true) : [];
}

/** Closed shapes a hatch or an area query can use. */
export function ringOf(w: World, ref: Ref): Pt[] | null {
  const o = objectOf(w, ref);
  if (o?.t === "circle") return circlePts(o.c, o.r);
  const v = verticesOf(w, ref), pts = v && (o?.t === "line" ? flatten(v.pts, v.closed, o.bulge) : v.pts);
  return v?.closed && pts && (curved(o?.t === "line" ? o.bulge : undefined) || v.pts.length > 2) && Math.abs(signedArea(pts)) > 1 ? pts : null;
}
