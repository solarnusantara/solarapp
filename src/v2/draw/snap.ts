// Where the pointer lands and what it is over. A grid over all curves keeps both fast on a large roof.
import { corners, type TurnedBox } from "../../pv/turned";
import { dist, footOn, inside, intersect, nearestOn, onCircle, type Curve } from "./geom";
import { allRefs, anchorAt, curvesOf, outlineOf, stateOf } from "./items";
import { refKey, type Obj, type Pt, type Ref, type World } from "./model";
import { gridCorners, tableGrid, textHeight } from "./looks";

export type SnapKind = "end" | "int" | "mid" | "centre" | "perp" | "near";
export const SNAPS: Array<[SnapKind, string]> = [["end", "Ujung"], ["int", "Perpotongan"], ["mid", "Tengah"], ["centre", "Pusat"], ["perp", "Tegak lurus"], ["near", "Terdekat"]];
export interface Hit { at: Pt; kind: SnapKind; ref?: Ref; i?: number }

interface Entry { c: Curve; ref?: Ref; i: number }
/** Lines that are not part of the drawing but can be snapped to: those of the underlays near a point. */
export type Under = (p: Pt, tol: number) => Curve[];
const CELL = 2000;
const key = (x: number, y: number) => x * 100003 + y;

export class Index {
  private cells = new Map<number, Entry[]>();
  /** Too long for the grid: always looked at. */
  private wide: Entry[] = [];
  /** `tall` is the letter height in roof mm, asked when picking since the sheet scale can change. */
  private texts: Array<{ ref: Ref; at: Pt; text: string; tall: () => number }> = [];
  private tables: Array<{ ref: Ref; o: Extract<Obj, { t: "table" }> }> = [];

  under?: Under;
  /** World millimetres of one millimetre of paper, at the scale of the plan sheet. */
  anno = 100;

  constructor(readonly world: World) {
    for (const ref of allRefs(world)) {
      const o = ref.k === "o" ? world.drawObjects[ref.id] : null;
      if (o?.t === "table") this.tables.push({ ref, o });
      if (o?.t === "text") this.texts.push({ ref, at: o.at, text: o.text, tall: () => textHeight(o, world, this.anno) * this.anno });
      else if (o?.t === "leader") this.texts.push({ ref, at: anchorAt(o.pts[o.pts.length - 1], world), text: o.text, tall: () => textHeight(o, world, this.anno) * this.anno });
      curvesOf(world, ref).forEach((c, i) => this.add({ c, ref, i }));
    }
    for (const m of world.modules) { const p = corners(m as TurnedBox); p.forEach((a, i) => this.add({ c: { k: "s", a, b: p[(i + 1) % 4] }, i })); }
  }
  private add(e: Entry) {
    const c = e.c;
    const x0 = Math.floor((c.k === "s" ? Math.min(c.a.x, c.b.x) : c.c.x - c.r) / CELL), x1 = Math.floor((c.k === "s" ? Math.max(c.a.x, c.b.x) : c.c.x + c.r) / CELL);
    const y0 = Math.floor((c.k === "s" ? Math.min(c.a.y, c.b.y) : c.c.y - c.r) / CELL), y1 = Math.floor((c.k === "s" ? Math.max(c.a.y, c.b.y) : c.c.y + c.r) / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { this.wide.push(e); return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = key(x, y), l = this.cells.get(k); if (l) l.push(e); else this.cells.set(k, [e]); }
  }
  /** Curves passing within `tol` of a point, nearest first. */
  near(p: Pt, tol: number): Array<Entry & { q: Pt; d: number }> {
    const found = new Set<Entry>(this.wide);
    // Zoomed far out the reach covers many cells; walking the filled ones is then cheaper.
    const span = Math.ceil((2 * tol) / CELL) + 1;
    if (span * span > this.cells.size) for (const l of this.cells.values()) for (const e of l) found.add(e);
    else for (let x = Math.floor((p.x - tol) / CELL); x <= Math.floor((p.x + tol) / CELL); x++) for (let y = Math.floor((p.y - tol) / CELL); y <= Math.floor((p.y + tol) / CELL); y++) for (const e of this.cells.get(key(x, y)) ?? []) found.add(e);
    const out: Array<Entry & { q: Pt; d: number }> = [];
    for (const e of found) { const q = nearestOn(e.c, p), d = dist(p, q); if (d <= tol) out.push({ ...e, q, d }); }
    return out.sort((a, b) => a.d - b.d);
  }

  /** The best object snap at the pointer, ends and crossings before middles and the rest. `from` is the previous point. */
  snap(p: Pt, tol: number, on: ReadonlySet<SnapKind>, from?: Pt, skip?: string): Hit | null {
    const other = (e: Entry) => !e.ref || refKey(e.ref) !== skip;
    const under = (this.under?.(p, tol) ?? []).map((c) => { const q = nearestOn(c, p); return { c, i: 0, q, d: dist(p, q), ref: undefined }; });
    const near = [...this.near(p, tol).filter(other), ...under].sort((a, b) => a.d - b.d).slice(0, 24);
    const best = new Map<SnapKind, Hit & { d: number }>();
    const offer = (kind: SnapKind, at: Pt, ref?: Ref, i?: number) => {
      if (!on.has(kind)) return;
      const d = dist(p, at), was = best.get(kind);
      if (d <= tol && (!was || d < was.d - 1e-6 || (d < was.d + 1e-6 && !was.ref && ref))) best.set(kind, { at, kind, ref, i, d });
    };
    for (const e of near) {
      const c = e.c, o = e.ref?.k === "o" ? this.world.drawObjects[e.ref.id] : null;
      // Key indices only mean something on shapes that keyPoint can find again.
      const ref = e.ref && (!o || o.t === "line" || o.t === "circle" || o.t === "arc" || o.t === "hatch") ? e.ref : undefined;
      if (c.k === "s") {
        const n = ref ? vertexCount(this.world, ref) : 0;
        offer("end", c.a, ref, e.i); offer("end", c.b, ref, ref ? (e.i + 1) % n : undefined);
        offer("mid", { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }, ref, e.i + 0.5);
      } else {
        if (c.sweep < 360) { offer("end", onCircle(c.c, c.r, c.a0), ref, 0); offer("end", onCircle(c.c, c.r, c.a0 + c.sweep), ref, 1); offer("mid", onCircle(c.c, c.r, c.a0 + c.sweep / 2), ref, 0.5); }
        else for (let i = 0; i < 4; i++) offer("end", onCircle(c.c, c.r, i * 90), ref, i);
      }
      if (from) for (const q of footOn(c, from)) offer("perp", q, ref);
      offer("near", e.q, undefined);
    }
    // A centre is offered from the curve round it and from the middle itself.
    for (const e of [...near, ...under, ...this.centres(p, tol).filter(other)]) if (e.c.k === "c") {
      const at = e.c.c, ref = e.ref?.k === "o" && (this.world.drawObjects[e.ref.id]?.t === "circle" || this.world.drawObjects[e.ref.id]?.t === "arc") ? e.ref : undefined;
      if (dist(p, at) <= tol || dist(p, nearestOn(e.c, p)) <= tol) { const d = dist(p, at); if (on.has("centre")) { const was = best.get("centre"); if (!was || d < was.d) best.set("centre", { at, kind: "centre", ref, i: -1, d }); } }
    }
    if (on.has("int")) for (let i = 0; i < near.length; i++) for (let k = i + 1; k < near.length; k++) for (const x of intersect(near[i].c, near[k].c)) offer("int", x);
    for (const kind of ["end", "int", "mid", "centre", "perp", "near"] as const) {
      const h = best.get(kind);
      // A centre counts from the rim too, but gives way to anything closer at hand.
      if (h && (kind !== "centre" || h.d <= tol || !best.has("near"))) return h;
    }
    return null;
  }
  private rounds: Entry[] | null = null;
  private centres(p: Pt, tol: number): Entry[] {
    this.rounds ??= [...new Set([...this.wide, ...[...this.cells.values()].flat()])].filter((e) => e.c.k === "c");
    return this.rounds.filter((e) => dist(p, (e.c as { c: Pt }).c) <= tol);
  }

  /** The object under the pointer; locked ones are skipped unless asked for. `px` is mm per screen pixel. */
  pick(p: Pt, px: number, o: { locked?: boolean; only?: (r: Ref) => boolean } = {}): Ref | null {
    const ok = (r: Ref) => (o.locked || !stateOf(this.world, r).locked) && (!o.only || o.only(r));
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i], h = Math.max(t.tall(), 4 * px), lines = t.text.split("\n");
      if (ok(t.ref) && p.x >= t.at.x - 4 * px && p.x <= t.at.x + Math.max(...lines.map((l) => l.length), 1) * h * 0.6 && p.y >= t.at.y - h && p.y <= t.at.y + (lines.length - 1) * h * 1.3 + 4 * px) return t.ref;
    }
    for (let i = this.tables.length - 1; i >= 0; i--) {
      const t = this.tables[i], [a, , b] = gridCorners(tableGrid(t.o, this.world, this.anno));
      if (ok(t.ref) && p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y) return t.ref;
    }
    // Drawn objects lie on top of the roof, so among equals they win.
    const hits = this.near(p, 8 * px).filter((e) => e.ref && ok(e.ref));
    const drawn = hits.find((e) => e.ref!.k === "o" && this.world.drawObjects[e.ref!.id]?.t !== "hatch") ?? hits.find((e) => e.ref!.k === "o");
    if (drawn && drawn.d <= hits[0].d + 3 * px) return drawn.ref!;
    if (hits.length) return hits[0].ref!;
    // Obstacles and filled hatches are also picked inside.
    for (const r of allRefs(this.world).reverse()) {
      if (r.k === "s" || (r.k === "o" && !["hatch", "wipe"].includes(this.world.drawObjects[r.id].t)) || !ok(r)) continue;
      const ring = r.k === "o" ? curvesOf(this.world, r).map((c) => (c as { a: Pt }).a) : outlineOf(this.world, r)!;
      if (ring.length > 2 && inside(p, ring)) return r;
    }
    return null;
  }

  /** Objects in a selection box. Dragged to the right it takes what lies wholly inside; to the left, all it touches. */
  box(from: Pt, to: Pt, px: number): Ref[] {
    const crossing = to.x < from.x, x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), y0 = Math.min(from.y, to.y), y1 = Math.max(from.y, to.y);
    const has = (p: Pt) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const sides = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]].map(([a, b, c, d]): Curve => ({ k: "s", a: { x: a, y: b }, b: { x: c, y: d } }));
    const whole = (c: Curve) => (c.k === "s" ? has(c.a) && has(c.b) : [0, 0.25, 0.5, 0.75, 1].every((t) => has(onCircle(c.c, c.r, c.a0 + c.sweep * t))) && (c.sweep < 360 || (c.c.x - c.r >= x0 && c.c.x + c.r <= x1 && c.c.y - c.r >= y0 && c.c.y + c.r <= y1)));
    const touches = (c: Curve) => whole(c) || (c.k === "s" && (has(c.a) || has(c.b))) || sides.some((s) => intersect(s, c).length > 0);
    return allRefs(this.world).filter((r) => {
      if (stateOf(this.world, r).locked) return false;
      const o = r.k === "o" ? this.world.drawObjects[r.id] : null;
      if (o?.t === "text") { const h = textHeight(o, this.world, this.anno) * this.anno, end = { x: o.at.x + o.text.length * h * 0.6, y: o.at.y - h }; return crossing ? has(o.at) || has(end) : has(o.at) && has(end); }
      if (o?.t === "table") { const all = gridCorners(tableGrid(o, this.world, this.anno)); return crossing ? all.some(has) : all.every(has); }
      const curves = curvesOf(this.world, r);
      return curves.length > 0 && (crossing ? curves.some(touches) : curves.every(whole));
    });
  }
}
const vertexCount = (w: World, ref: Ref): number => {
  if (ref.k === "s") return w.segments.find((s) => s.id === ref.id)?.polygon.length ?? 1;
  if (ref.k !== "o") return 4;
  const o = w.drawObjects[ref.id];
  return o?.t === "line" ? o.pts.length : o?.t === "hatch" ? o.pts.length : 1;
};
