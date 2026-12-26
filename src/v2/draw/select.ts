// Choosing many at once: by a line drawn across, by a shape drawn round, and by what things are.
import { corners, type TurnedBox } from "../../pv/turned";
import { edges, inside, intersect, onCircle, type Curve } from "./geom";
import { allRefs, curvesOf, stateOf } from "./items";
import { layersOf, type Obj, type ObjType, type Pt, type Ref, type World } from "./model";

export interface Picked { refs: Ref[]; modules: number[] }
type Module = TurnedBox & { id?: number };

/** A point or two that stand for an object without curves. */
const spots = (w: World, ref: Ref): Pt[] => { const o = ref.k === "o" ? w.drawObjects[ref.id] : null; return o?.t === "text" || o?.t === "table" ? [o.at] : []; };
const usable = (w: World) => allRefs(w).filter((r) => !stateOf(w, r).locked);

interface Box { x0: number; y0: number; x1: number; y1: number }
const boxOf = (pts: Pt[]): Box => pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const meet = (a: Box, b: Box) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;

/** Everything the line passes through. */
export function fence(w: World, path: Pt[]): Picked {
  const cut: Curve[] = edges(path), box = boxOf(path);
  const crosses = (c: Curve) => cut.some((s) => intersect(s, c).length > 0);
  return {
    refs: usable(w).filter((r) => curvesOf(w, r).some(crosses)),
    modules: (w.modules as Module[]).flatMap((m) => { const c = corners(m); return m.id !== undefined && meet(box, boxOf(c)) && edges(c, true).some(crosses) ? [m.id] : []; }),
  };
}

/** Everything wholly inside the shape. */
export function lasso(w: World, ring: Pt[]): Picked {
  const cut = edges(ring, true), box = boxOf(ring);
  const points = (c: Curve) => (c.k === "s" ? [c.a, c.b] : [0, 0.25, 0.5, 0.75, 1].map((t) => onCircle(c.c, c.r, c.a0 + c.sweep * t)));
  const within = (c: Curve) => points(c).every((p) => inside(p, ring)) && !cut.some((s) => intersect(s, c).length > 0);
  return {
    refs: usable(w).filter((r) => { const curves = curvesOf(w, r); return curves.length ? curves.every(within) : spots(w, r).some((p) => inside(p, ring)); }),
    modules: (w.modules as Module[]).flatMap((m) => { if (m.id === undefined) return []; const c = corners(m), b = boxOf(c); return b.x0 >= box.x0 && b.y0 >= box.y0 && c.every((p) => inside(p, ring)) ? [m.id] : []; }),
  };
}

const TYPE_NAMES: Record<ObjType, string> = { line: "Garis", circle: "Lingkaran", arc: "Busur", text: "Teks", leader: "Penunjuk", dim: "Ukuran", hatch: "Arsir", insert: "Simbol", table: "Tabel", wipe: "Penutup" };

/** What one thing counts as when picking everything like it. */
function likeness(w: World, r: Ref): string {
  const o = r.k === "o" ? w.drawObjects[r.id] : null;
  return o ? `${o.t}|${o.layer}|${o.t === "insert" ? o.block : ""}` : r.k;
}
export function similar(w: World, refs: Ref[]): Ref[] {
  const wanted = new Set(refs.map((r) => likeness(w, r)));
  return usable(w).filter((r) => wanted.has(likeness(w, r)));
}

export interface Group { key: string; label: string; refs: Ref[] }
/** The things there are, by kind and by layer, each with what it would select. `among` narrows a selection. */
export function groups(w: World, among?: Ref[]): Group[] {
  const list = among ?? usable(w), found = new Map<string, Group>();
  const put = (key: string, label: string, r: Ref) => { let g = found.get(key); if (!g) found.set(key, (g = { key, label, refs: [] })); g.refs.push(r); };
  const layers = layersOf(w);
  for (const r of list) {
    if (r.k === "s") put("s", "Segmen atap", r);
    else if (r.k === "w") put("w", "Jalur jalan", r);
    else if (r.k === "b") {
      put("b", "Penghalang", r);
      if (!w.obstacles.find((o) => String(o.id) === r.id)?.heightM) put("b0", "Penghalang tanpa tinggi", r);
    } else {
      const o: Obj | undefined = w.drawObjects[r.id];
      if (!o) continue;
      put(`t:${o.t}`, TYPE_NAMES[o.t], r);
      put(`l:${o.layer}`, `Lapisan ${layers.find((l) => l.id === o.layer)?.name ?? "Gambar"}`, r);
    }
  }
  return [...found.values()].sort((a, b) => Number(a.key.startsWith("l:")) - Number(b.key.startsWith("l:")) || a.label.localeCompare(b.label, "id"));
}
