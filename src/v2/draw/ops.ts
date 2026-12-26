// Changes that reach across kinds of object: move, copy, turn, mirror, erase, stretch. Each returns one
// change, saved and undone as one step.
import type { FieldSegment, Obstacle, Panel, Walkway } from "../../PVLayout";
import { outlineOf as edgeOf, shapeFrom, type Shaped } from "../../pv/shape";
import { asLine, corners, overlap } from "../../pv/turned";
import { badArea, fill, follow, moveTogether, nextName, renumber } from "../draft";
import { apply, isMirror, norm360, turned, type Move } from "./geom";
import { anchorAt, hatchRing } from "./items";
import { newId, refKey, type Anchor, type Block, type Layer, type Style, type Obj, type Pt, type Ref, type World } from "./model";

export interface Change {
  objects?: Record<string, Obj | null>; blocks?: Record<string, Block | null>; layers?: Record<string, Layer | null>; styles?: Record<string, Style | null>;
  /** Modules of the roof to select. */ modules?: number[];
  segments?: FieldSegment[]; obstacles?: Obstacle[]; walkways?: Walkway[];
  /** What is selected afterwards. */ select?: Ref[]; note?: string; /** Part of the drawing to fill the screen with. */ zoom?: [Pt, Pt];
}
export type Result = Change | { why: string };
export type Generate = (s: FieldSegment, obstacles: Obstacle[], walkways: Walkway[]) => Panel[];

/** What hangs on other objects, written where it is now, before anything moves. */
export function settled(o: Obj, w: World): Obj {
  const at = (a: Anchor): Anchor => ({ ...a, ...anchorAt(a, w) });
  if (o.t === "dim") return { ...o, a: at(o.a), b: at(o.b), c: o.c && at(o.c) };
  if (o.t === "leader") return { ...o, pts: o.pts.map(at) };
  return o.t === "hatch" ? { ...o, pts: hatchRing(w, o) } : o;
}

const moved = (m: Move, a: Anchor, keep: Map<string, Ref>): Anchor => {
  const p = apply(m, a), ref = a.ref && keep.get(refKey(a.ref));
  return ref ? { ...p, ref, i: a.i } : p;
};
/** One drawn object moved. `keep` maps what moves along to what it is afterwards; other attachments are let go. */
export function moveObj(o: Obj, m: Move, keep: Map<string, Ref> = new Map()): Obj {
  const to = (p: Pt) => apply(m, p), flip = isMirror(m);
  switch (o.t) {
    case "line": return { ...o, pts: o.pts.map(to), bulge: flip ? o.bulge?.map((b) => -b) : o.bulge };
    case "circle": return { ...o, c: to(o.c) };
    case "arc": return { ...o, c: to(o.c), a0: norm360(flip ? turned(m, o.a0 + o.sweep) : turned(m, o.a0)) };
    // Writing stays readable when mirrored.
    case "text": return { ...o, at: to(o.at), rot: flip ? o.rot : (Math.round(turned(m, o.rot ?? 0) * 100) / 100) % 360 || undefined };
    case "leader": return { ...o, pts: o.pts.map((a) => moved(m, a, keep)) };
    case "dim": {
      const quarter = Math.round(turned(m, 0) / 90);
      // A level or plumb dimension turned by an odd angle measures along its own line from then on.
      const mode = o.mode !== "x" && o.mode !== "y" ? o.mode : Math.abs(turned(m, 0) - quarter * 90) > 0.01 ? "aligned" : quarter % 2 ? (o.mode === "x" ? "y" : "x") : o.mode;
      return { ...o, mode, a: moved(m, o.a, keep), b: moved(m, o.b, keep), c: o.c && moved(m, o.c, keep), at: to(o.at), textAt: o.textAt && to(o.textAt) };
    }
    case "hatch": return { ...o, pts: o.pts.map(to), of: o.of && keep.get(refKey(o.of)) };
    case "wipe": return { ...o, pts: o.pts.map(to) };
    // A table stays upright; only its corner moves.
    case "table": return { ...o, at: to(o.at) };
    case "insert": {
      // Reflecting a turned symbol: see the matrix R(2f) diag(1,-1) R(t) diag(s,1).
      const rot = flip ? norm360(turned(m, 0) - o.rot + 180) : norm360(turned(m, o.rot));
      return { ...o, at: to(o.at), rot: Math.round(rot * 1000) / 1000, flip: flip ? !o.flip : o.flip };
    }
  }
}

/** An obstacle turns to any angle: off the square it becomes a free shape. A walkway stays a rectangle. */
function movedBox<T extends Shaped>(b: T, m: Move, free: boolean): T | null {
  const same = m.a === 1 && m.d === 1 && !m.b && !m.c;
  if (b.shape === "polygon" && !same) return { ...b, ...shapeFrom(edgeOf(b).map((q) => apply(m, q))) };
  if (b.shape === "circle") { const c = apply(m, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); return { ...b, x: Math.round(c.x - b.w / 2), y: Math.round(c.y - b.h / 2) }; }
  const p = corners({ x: b.x, y: b.y, w: b.w, h: b.h }).map((q) => apply(m, q)), x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y));
  const w = Math.max(...p.map((q) => q.x)) - x, h = Math.max(...p.map((q) => q.y)) - y;
  // Still square to the canvas: every corner lies on the edge of the box round them.
  if (!p.every((q) => (Math.abs(q.x - x) < 1 || Math.abs(q.x - x - w) < 1) && (Math.abs(q.y - y) < 1 || Math.abs(q.y - y - h) < 1))) return free ? { ...b, ...shapeFrom(p) } : null;
  return { ...b, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}
const SQUARE = "Jalur jalan hanya bisa diputar atau dicermin lurus, kelipatan 90°.";

/** A module under a move: the same size, at its new place and angle. */
function movedPanel(p: Panel, m: Move): Panel {
  const c = apply(m, { x: p.x + p.w / 2, y: p.y + p.h / 2 });
  let rot = asLine(Math.round(turned(m, p.rot ?? 0) * 1000) / 1000), w = p.w, h = p.h;
  if (Math.abs(Math.abs(rot) - 90) < 0.001) { [w, h] = [h, w]; rot = 0; }
  return { ...p, x: c.x - w / 2, y: c.y - h / 2, w, h, rot: rot || undefined };
}
function movedSegment(s: FieldSegment, m: Move, north: number): FieldSegment {
  // Compass direction to canvas angle and back.
  const azimuth = Math.round(norm360(turned(m, s.azimuth + north - 90) - north + 90) * 10) / 10;
  return { ...s, polygon: s.polygon.map((p) => apply(m, p)), rotation: asLine(Math.round(turned(m, s.rotation ?? 0) * 1000) / 1000) || undefined, azimuth, panels: s.panels.map((p) => movedPanel(p, m)) };
}
const isShift = (m: Move) => m.a === 1 && m.d === 1 && !m.b && !m.c;

/** Drawn objects that would hang on something about to go keep the place they have now. */
function letGo(w: World, gone: Set<string>, objects: Record<string, Obj | null>) {
  const free = (a: Anchor): Anchor => (a.ref && gone.has(refKey(a.ref)) ? anchorAt(a, w) : a);
  for (const o of Object.values(w.drawObjects)) {
    if (gone.has(`o:${o.id}`)) continue;
    const now = o.t === "dim" ? { ...o, a: free(o.a), b: free(o.b), c: o.c && free(o.c) } : o.t === "leader" ? { ...o, pts: o.pts.map(free) } : o.t === "hatch" && o.of && gone.has(refKey(o.of)) ? { ...o, pts: hatchRing(w, o), of: undefined } : o;
    if (JSON.stringify(now) !== JSON.stringify(o)) objects[o.id] = now;
  }
}

/** Moves or copies the chosen objects. `copies` holds one move per copy; without it the originals move. */
export function transform(w: World, refs: Ref[], m: Move | Move[], copy: boolean, generate: Generate): Result {
  const moves = Array.isArray(m) ? m : [m], objects: Record<string, Obj | null> = {}, select: Ref[] = [];
  let segments = w.segments, obstacles = w.obstacles, walkways = w.walkways, lost = 0;
  const picked = (k: Ref["k"]) => new Set(refs.filter((r) => r.k === k).map((r) => r.id));
  const seg = picked("s"), box = picked("b"), way = picked("w");
  let top = Math.max(0, ...w.obstacles.map((o) => Number(o.id) || 0)), ways = w.walkways.length;
  for (const move of moves) {
    const keep = new Map<string, Ref>();
    for (const r of refs) keep.set(refKey(r), copy ? { k: r.k, id: r.k === "b" ? String(++top) : newId(r.k === "s" ? "seg" : r.k === "w" ? "w" : "d") } : r);
    const id = (r: Ref["k"], old: string) => keep.get(`${r}:${old}`)!.id;
    for (const r of refs) if (r.k === "o" && w.drawObjects[r.id]) { const o = { ...moveObj(settled(w.drawObjects[r.id], w), move, keep), id: id("o", r.id) }; objects[o.id] = o; }
    for (const list of ["b", "w"] as const) {
      const chosen = list === "b" ? box : way;
      if (!chosen.size) continue;
      const from: Array<Obstacle | Walkway> = (list === "b" ? w.obstacles : w.walkways).filter((o) => chosen.has(String(o.id)));
      const made: Array<Obstacle | Walkway> = [];
      for (const o of from) {
        const n = movedBox(o, move, list === "b");
        if (!n) return { why: SQUARE };
        made.push(copy ? ({ ...n, id: list === "b" ? Number(id("b", String(o.id))) : id("w", String(o.id)), label: list === "b" ? `Penghalang ${Number(id("b", String(o.id)))}` : `Jalur jalan ${++ways}` } as Obstacle | Walkway) : n);
      }
      const merge = <T extends Obstacle | Walkway>(all: T[]): T[] => (copy ? [...all, ...(made as T[])] : all.map((o) => (made.find((x) => x.id === o.id) as T) ?? o));
      if (list === "b") obstacles = merge(obstacles); else walkways = merge(walkways);
    }
    if (seg.size) {
      const k = { obstacles, walkways };
      if (isShift(move) && !copy) segments = moveTogether(segments, seg, { x: move.e, y: move.f }, k, generate);
      else {
        const still = copy ? segments : segments.filter((s) => !seg.has(s.id));
        let done = [...still];
        for (const s of w.segments.filter((x) => seg.has(x.id))) {
          let n = movedSegment(copy ? s : segments.find((x) => x.id === s.id)!, move, w.north);
          if (copy) n = { ...n, id: id("s", s.id), name: nextName(done.map((x) => x.name)) };
          if (isShift(move)) n = { ...n, panels: s.panels.length ? fill(n, done, k, generate) : [] };
          else {
            const block = [...k.obstacles, ...k.walkways, ...done.filter((x) => x.visible !== false).flatMap((x) => x.panels)], panels = n.panels.filter((p) => !block.some((b) => overlap(p, b, 1)));
            lost += n.panels.length - panels.length;
            n = { ...n, panels };
          }
          done.push(n);
        }
        segments = renumber(copy ? done : segments.map((s) => done.find((x) => x.id === s.id) ?? s));
      }
    }
    select.push(...keep.values());
  }
  // Boxes moved after the segments were drawn over are still cleared of modules.
  if ((box.size || way.size) && !seg.size) segments = renumber(segments.map((s) => follow(s, s, segments, w, { obstacles, walkways }, generate).segment));
  return { objects, ...(segments !== w.segments && { segments }), ...(obstacles !== w.obstacles && { obstacles }), ...(walkways !== w.walkways && { walkways }), select, ...(lost > 0 && { note: `${lost} modul dilepas karena menimpa penghalang atau segmen lain.` }) };
}

export function erase(w: World, refs: Ref[], generate: Generate): Change {
  const gone = new Set(refs.map(refKey)), objects: Record<string, Obj | null> = {};
  for (const r of refs) if (r.k === "o") objects[r.id] = null;
  letGo(w, gone, objects);
  const obstacles = w.obstacles.filter((o) => !gone.has(`b:${o.id}`)), walkways = w.walkways.filter((o) => !gone.has(`w:${o.id}`));
  let segments = w.segments.filter((s) => !gone.has(`s:${s.id}`));
  const boxes = obstacles.length !== w.obstacles.length || walkways.length !== w.walkways.length;
  if (boxes) segments = renumber(segments.map((s) => follow(s, s, segments, w, { obstacles, walkways }, generate).segment));
  return { objects, select: [], ...((boxes || segments.length !== w.segments.length) && { segments }), ...(obstacles.length !== w.obstacles.length && { obstacles }), ...(walkways.length !== w.walkways.length && { walkways }) };
}

/** CAD stretch: only the corners inside the box move; what lies wholly inside moves whole. */
export function stretch(w: World, refs: Ref[], a: Pt, b: Pt, d: Pt, generate: Generate): Result {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const has = (p: Pt) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1, go = <T extends Pt>(p: T): T => (has(p) ? { ...p, x: p.x + d.x, y: p.y + d.y } : p);
  const m: Move = { a: 1, b: 0, c: 0, d: 1, e: d.x, f: d.y }, objects: Record<string, Obj | null> = {};
  let obstacles = w.obstacles, walkways = w.walkways, segments = w.segments;
  const box = <T extends { x: number; y: number; w: number; h: number }>(o: T): T => {
    const inX = (x: number) => x >= x0 && x <= x1, inY = (y: number) => y >= y0 && y <= y1;
    const c = corners({ x: o.x, y: o.y, w: o.w, h: o.h }).filter(has);
    if (!c.length) return o;
    const left = c.some((p) => inX(o.x) && p.x === o.x), right = c.some((p) => p.x === o.x + o.w && inX(p.x)), up = c.some((p) => p.y === o.y && inY(p.y)), down = c.some((p) => p.y === o.y + o.h && inY(p.y));
    const w2 = Math.abs(o.w + (right ? d.x : 0) - (left ? d.x : 0)), h2 = Math.abs(o.h + (down ? d.y : 0) - (up ? d.y : 0));
    return { ...o, x: Math.round(o.x + (left ? d.x : 0)), y: Math.round(o.y + (up ? d.y : 0)), w: Math.round(w2), h: Math.round(h2) };
  };
  for (const r of refs) {
    if (r.k === "b") obstacles = obstacles.map((o) => (String(o.id) === r.id ? box(o) : o));
    if (r.k === "w") walkways = walkways.map((o) => (o.id === r.id ? box(o) : o));
    const o = r.k === "o" && w.drawObjects[r.id] ? settled(w.drawObjects[r.id], w) : null;
    if (!o) continue;
    if (o.t === "line") objects[o.id] = { ...o, pts: o.pts.map(go) };
    else if (o.t === "leader") objects[o.id] = { ...o, pts: o.pts.map((p) => (p.ref ? p : go(p))) };
    else if (o.t === "hatch" || o.t === "wipe") objects[o.id] = { ...o, pts: o.pts.map(go) };
    else if (o.t === "dim") objects[o.id] = { ...o, a: o.a.ref ? o.a : go(o.a), b: o.b.ref ? o.b : go(o.b), c: o.c && (o.c.ref ? o.c : go(o.c)), at: go(o.at), textAt: o.textAt && go(o.textAt) };
    else if (has("at" in o ? o.at : o.c)) objects[o.id] = moveObj(o, m);
  }
  if (refs.some((r) => r.k === "s")) {
    const k = { obstacles: w.obstacles, walkways: w.walkways };
    for (const r of refs) {
      const s = r.k === "s" ? segments.find((x) => x.id === r.id) : null;
      if (!s) continue;
      const polygon = s.polygon.map(go), why = badArea(polygon);
      if (why) return { why };
      segments = segments.map((x) => (x.id === s.id ? follow(s, { ...s, polygon }, segments, k, k, generate).segment : x));
    }
    segments = renumber(segments);
  }
  const boxes = obstacles.some((o, i) => o !== w.obstacles[i]) || walkways.some((o, i) => o !== w.walkways[i]);
  if (boxes) segments = renumber(segments.map((s) => follow(s, s, segments, w, { obstacles, walkways }, generate).segment));
  return { objects, ...(segments !== w.segments && { segments }), ...(boxes && { obstacles, walkways }) };
}
