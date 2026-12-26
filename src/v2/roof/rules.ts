// Walkway, array size and edge-distance checks against values the user enters. No Indonesian rule was found for
// rooftop pathways, so nothing here has a default and nothing is called a standard.
import type { SavedLayout } from "../../engine/layoutStore";
import { levelled, type TurnedBox } from "../../pv/turned";
import { num } from "../format";
import { roofLinesOf } from "../roofKit";
import { parapetMm } from "./building";

export interface Rules {
  /** Free strip from the roof edge to the modules, m. */ edgeM?: number;
  /** Longest side of one block of modules, m. */ maxArrayM?: number;
  /** Narrowest walkway, and the gap that separates two blocks, m. */ pathM?: number;
  /** A walkway this close to an edge needs a lifeline or a parapet, m. */ fallM?: number;
  /** Parapet from this height counts as protection, mm. */ parapetSafeMm?: number;
  /** Ballast bases and pads stay this far from the edge, for drainage, m. */ padEdgeM?: number;
  source?: string;
}
export const rulesOf = (l: SavedLayout | null | undefined): Rules => {
  const r = (l?.settings as any)?.rules ?? {}, out: Rules = {};
  for (const k of ["edgeM", "maxArrayM", "pathM", "fallM", "parapetSafeMm", "padEdgeM"] as const) if (typeof r[k] === "number" && r[k] > 0) out[k] = r[k];
  if (typeof r.source === "string") out.source = r.source;
  return out;
};

type P = { x: number; y: number };
export interface Finding { code: "edge" | "array" | "path" | "fall" | "drain"; text: string; boxes: TurnedBox[] }
interface Edge { a: P; b: P; seg: any; i: number }

const distance = (p: P, a: P, b: P) => {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const insideOf = (p: P, poly: P[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i].y > p.y !== poly[j].y > p.y && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
  return c;
};
const cornersOf = (b: TurnedBox): P[] => {
  const a = ((b.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = b.x + b.w / 2, y = b.y + b.h / 2;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ x: x + (u * b.w * c - v * b.h * s) / 2, y: y + (u * b.w * s + v * b.h * c) / 2 }));
};

const visible = (l: SavedLayout | null): any[] => ((l?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length > 2);

/** Edges where the roof really ends: an edge against or inside another segment is a ridge or a join. */
export function roofEdges(layout: SavedLayout | null): Edge[] {
  const segs = visible(layout);
  return segs.flatMap((seg) => (seg.polygon as P[]).flatMap((a, i) => {
    const b = seg.polygon[(i + 1) % seg.polygon.length], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const joined = segs.some((o) => o !== seg && (insideOf(mid, o.polygon) || (o.polygon as P[]).some((p, k) => distance(mid, p, o.polygon[(k + 1) % o.polygon.length]) < 100)));
    return joined ? [] : [{ a, b, seg, i }];
  }));
}
export const edgeDistance = (p: P, edges: Edge[]) => edges.reduce((d, e) => Math.min(d, distance(p, e.a, e.b)), Infinity);

/** Modules closer together than `gapMm` are one block; sizes are measured along the first module's own axes. */
function blocks(panels: TurnedBox[], gapMm: number): TurnedBox[][] {
  if (!panels.length) return [];
  const flat = panels.map((p) => levelled({ ...p, rot: Number(p.rot) || 0 })), up = panels.map((_, i) => i);
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const cell = Math.max(...flat.map((p) => Math.max(p.w, p.h))) + gapMm, grid = new Map<string, number[]>();
  flat.forEach((p, i) => {
    const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (const j of grid.get(`${x},${y}`) ?? []) {
      const q = flat[j];
      if (Math.max(q.x - p.x - p.w, p.x - q.x - q.w) < gapMm - 1 && Math.max(q.y - p.y - p.h, p.y - q.y - q.h) < gapMm - 1) up[root(i)] = root(j);
    }
    grid.get(`${gx},${gy}`)?.push(i) ?? grid.set(`${gx},${gy}`, [i]);
  });
  const out = new Map<number, number[]>();
  panels.forEach((_, i) => out.get(root(i))?.push(i) ?? out.set(root(i), [i]));
  return [...out.values()].map((ids) => ids.map((i) => panels[i]));
}
const sides = (group: TurnedBox[]) => {
  const rot = Number(group[0].rot) || 0, flat = group.map((p) => levelled({ ...p, rot: (Number(p.rot) || 0) - rot })), a = (-rot * Math.PI) / 180;
  const at = flat.map((f, i) => { const p = group[i], cx = p.x + p.w / 2, cy = p.y + p.h / 2, x = cx * Math.cos(a) - cy * Math.sin(a), y = cx * Math.sin(a) + cy * Math.cos(a); return { x0: x - f.w / 2, x1: x + f.w / 2, y0: y - f.h / 2, y1: y + f.h / 2 }; });
  return Math.max(at.reduce((m, q) => Math.max(m, q.x1), -Infinity) - at.reduce((m, q) => Math.min(m, q.x0), Infinity), at.reduce((m, q) => Math.max(m, q.y1), -Infinity) - at.reduce((m, q) => Math.min(m, q.y0), Infinity));
};

/** `bases` are the ballast or mounting bases on the plan, for the drainage distance. */
export function findings(layout: SavedLayout | null, bases: P[] = []): Finding[] {
  const r = rulesOf(layout), out: Finding[] = [];
  if (!layout || ![r.edgeM, r.maxArrayM, r.pathM, r.fallM, r.padEdgeM].some(Boolean)) return out;
  const segs = visible(layout), edges = roofEdges(layout), panels = segs.flatMap((s) => s.panels ?? []) as TurnedBox[];
  const walkways = ((layout.walkways ?? []) as any[]).filter((w) => w.visible !== false);
  if (r.edgeM) {
    const near = panels.filter((p) => cornersOf(p).some((c) => edgeDistance(c, edges) < r.edgeM! * 1000 - 1));
    if (near.length) out.push({ code: "edge", boxes: near, text: `${num(near.length)} modul lebih dekat dari ${num(r.edgeM, 2)} m ke tepi atap.` });
  }
  if (r.maxArrayM && r.pathM) {
    const big = blocks(panels, r.pathM * 1000).map((g) => ({ g, long: sides(g) })).filter((x) => x.long > r.maxArrayM! * 1000 + 1);
    if (big.length) out.push({ code: "array", boxes: big.flatMap((x) => x.g), text: `${num(big.length)} blok modul lebih panjang dari ${num(r.maxArrayM, 1)} m tanpa jalur ${num(r.pathM, 2)} m, terpanjang ${num(Math.max(...big.map((x) => x.long)) / 1000, 1)} m.` });
  }
  if (r.pathM) {
    const thin = walkways.filter((w) => Math.min(w.w, w.h) < r.pathM! * 1000 - 1);
    if (thin.length) out.push({ code: "path", boxes: thin, text: `${num(thin.length)} jalur pejalan lebih sempit dari ${num(r.pathM, 2)} m.` });
  }
  if (r.fallM) {
    const lines = roofLinesOf(layout).filter((l) => l.kind === "safety"), reach = r.fallM * 1000;
    const open = edges.filter((e) => !(r.parapetSafeMm && parapetMm(e.seg, e.i) >= r.parapetSafeMm));
    const bad = walkways.filter((w) => {
      // Points round the walkway, so a long one that passes an edge is caught between its corners too.
      const c = cornersOf(w), round = c.flatMap((p, i) => Array.from({ length: 8 }, (_, k) => ({ x: p.x + ((c[(i + 1) % 4].x - p.x) * k) / 8, y: p.y + ((c[(i + 1) % 4].y - p.y) * k) / 8 })));
      return round.some((p) => edgeDistance(p, open) < reach - 1 && !lines.some((l) => l.points.some((q, i) => i && distance(p, l.points[i - 1], q) <= reach)));
    });
    if (bad.length) out.push({ code: "fall", boxes: bad, text: `${num(bad.length)} jalur pejalan kurang dari ${num(r.fallM, 2)} m ke tepi tanpa tali pengaman atau parapet.` });
  }
  if (r.padEdgeM) {
    const near = bases.filter((p) => edgeDistance(p, edges) < r.padEdgeM! * 1000 - 1);
    if (near.length) out.push({ code: "drain", boxes: near.map((p) => ({ x: p.x - 150, y: p.y - 150, w: 300, h: 300 })), text: `${num(near.length)} alas lebih dekat dari ${num(r.padEdgeM, 2)} m ke tepi atap, aliran air bisa terhalang.` });
  }
  return out;
}
