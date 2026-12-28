// Walkway, array size and edge-distance checks against values the user enters. No Indonesian rule was found for
// rooftop pathways, so nothing here has a default and nothing is called a standard.
import type { SavedLayout } from "../../engine/layoutStore";
import { levelled, type TurnedBox } from "../../pv/turned";
import { num } from "../format";
import { pinsOf } from "../pins";
import { roofLinesOf } from "../roofKit";
import { parapetMm } from "./building";
import { purlinLines, roofFrames } from "../mounting";

export interface Rules {
  /** Free strip from the roof edge to the modules, m. */ edgeM?: number;
  /** Longest side of one block of modules, m. */ maxArrayM?: number;
  /** The other side of the block where the rule gives its own, m. */ maxWidthM?: number;
  /** Free space round a skylight or smoke vent, m. */ skylightM?: number;
  /** Free space round the hatch or door onto the roof, m. */ hatchM?: number;
  /** Free strip either side of a fire wall or expansion joint, m. */ wallM?: number;
  /** No module further than this from a walkway or the edge of its block, m. */ reachM?: number;
  /** Narrowest walkway, and the gap that separates two blocks, m. */ pathM?: number;
  /** A walkway this close to an edge needs a lifeline or a parapet, m. */ fallM?: number;
  /** Parapet from this height counts as protection, mm. */ parapetSafeMm?: number;
  /** Ballast bases and pads stay this far from the edge, for drainage, m. */ padEdgeM?: number;
  source?: string;
  /** Which ready-made set was chosen last. */ preset?: string;
  /** Per number, the ready-made set it was copied from. It counts only while the number is still that set's. */ cited?: Partial<Record<RuleNumber, string>>;
  /** Can the roof covering or the insulation under it burn, and who says so. */ combust?: "ya" | "tidak"; combustSource?: string;
  /** Roofs where a person decided against these rules, with the reason. */ waived?: Record<string, string>;
}
const NUMBERS = ["edgeM", "maxArrayM", "maxWidthM", "pathM", "skylightM", "hatchM", "wallM", "reachM", "fallM", "parapetSafeMm", "padEdgeM"] as const;
export type RuleNumber = (typeof NUMBERS)[number];
export const rulesOf = (l: SavedLayout | null | undefined): Rules => {
  const r = (l?.settings as any)?.rules ?? {}, out: Rules = {};
  for (const k of NUMBERS) if (typeof r[k] === "number" && r[k] > 0) out[k] = r[k];
  for (const k of ["source", "preset", "combustSource"] as const) if (typeof r[k] === "string") out[k] = r[k];
  if (r.combust === "ya" || r.combust === "tidak") out.combust = r.combust;
  if (r.cited && typeof r.cited === "object") out.cited = r.cited;
  const waived = Object.entries(r.waived ?? {}).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim());
  if (waived.length) out.waived = Object.fromEntries(waived);
  return out;
};

type P = { x: number; y: number };
export interface Finding { code: "edge" | "array" | "path" | "fall" | "drain" | "skylight" | "hatch" | "wall" | "gutter" | "reach"; text: string; boxes: TurnedBox[] }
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

/** What the rules leave unchecked. A roof with any of these never reads as in order. */
export function ruleGaps(layout: SavedLayout | null): string[] {
  const r = rulesOf(layout), out: string[] = [];
  if (!r.edgeM) out.push("Jarak dari tepi atap belum diisi.");
  if (!r.maxArrayM) out.push("Ukuran blok belum diisi.");
  if (!r.pathM) out.push(r.maxArrayM || r.reachM ? "Ukuran blok dan jangkauan belum diperiksa: isi lebar jalur." : "Lebar jalur belum diisi.");
  if (!r.skylightM && ((layout?.obstacles ?? []) as any[]).some(isVent)) out.push("Jarak ke skylight dan ventilasi asap belum diisi.");
  return out;
}
export const isVent = (o: any) => o.visible !== false && (o.type === "skylight" || /asap|smoke|vent/i.test(o.label ?? ""));

const visible = (l: SavedLayout | null): any[] => ((l?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length > 2);

const JOIN_MM = 100;
/** Edges where the roof really ends. The stretch of an edge against or inside another segment is a ridge or a join;
    the rest of that edge stays an edge, however small the neighbour. */
export function roofEdges(layout: SavedLayout | null): Edge[] {
  const segs = visible(layout);
  return segs.flatMap((seg) => (seg.polygon as P[]).flatMap((a, i) => {
    const b = seg.polygon[(i + 1) % seg.polygon.length] as P, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (!len) return [];
    const at = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t }), others = segs.filter((o) => o !== seg), cuts = [0, 1];
    // Where another outline starts or ends along this edge, or crosses it.
    for (const o of others) (o.polygon as P[]).forEach((p, k) => {
      const q = o.polygon[(k + 1) % o.polygon.length] as P, t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len);
      if (distance(p, a, b) < JOIN_MM) cuts.push(t);
      const cross = dx * (q.y - p.y) - dy * (q.x - p.x);
      if (cross) { const u = ((p.x - a.x) * (q.y - p.y) - (p.y - a.y) * (q.x - p.x)) / cross, v = ((p.x - a.x) * dy - (p.y - a.y) * dx) / cross; if (v > 0 && v < 1) cuts.push(u); }
    });
    const joined = (p: P) => others.some((o) => insideOf(p, o.polygon) || (o.polygon as P[]).some((q, k) => distance(p, q, o.polygon[(k + 1) % o.polygon.length]) < JOIN_MM));
    const stops = [...new Set(cuts.map((t) => Math.min(1, Math.max(0, t))))].sort((x, y) => x - y), free: Array<[number, number]> = [];
    for (let k = 0; k + 1 < stops.length; k++) {
      const [t0, t1] = [stops[k], stops[k + 1]];
      if (joined(at((t0 + t1) / 2))) continue;
      const last = free[free.length - 1];
      if (last && last[1] === t0) last[1] = t1; else free.push([t0, t1]);
    }
    return free.filter(([t0, t1]) => (t1 - t0) * len >= JOIN_MM).map(([t0, t1]) => ({ a: at(t0), b: at(t1), seg, i }));
  }));
}
export const edgeDistance = (p: P, edges: Edge[]) => edges.reduce((d, e) => Math.min(d, distance(p, e.a, e.b)), Infinity);

const segmentsCross = (a: P, b: P, c: P, d: P) => {
  const side = (p: P, q: P, r: P) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};
/** Distance from a box to a line or outline, 0 when they touch or cross or the line lies inside the box. */
function apart(box: P[], line: P[], closed: boolean): number {
  if (line.some((p) => insideOf(p, box)) || (closed && box.some((p) => insideOf(p, line)))) return 0;
  let d = Infinity;
  const n = closed ? line.length : line.length - 1;
  for (let k = 0; k < Math.max(1, n); k++) {
    const a = line[k], b = line[(k + 1) % line.length];
    box.forEach((c, i) => {
      const e = box[(i + 1) % 4];
      if (segmentsCross(c, e, a, b)) d = 0;
      d = Math.min(d, distance(c, a, b), distance(a, c, e), distance(b, c, e));
    });
  }
  return d;
}

export type ClearCode = "edge" | "skylight" | "hatch" | "wall" | "gutter";
/** One thing modules keep away from, and how far in mm. A fire wall counts even with no distance given: nothing goes over it. */
export interface Clear { code: ClearCode; mm: number; line: P[]; closed: boolean; name: string }
export function clearances(layout: SavedLayout | null): Clear[] {
  if (!layout) return [];
  const r = rulesOf(layout), out: Clear[] = [];
  if (r.edgeM) for (const e of roofEdges(layout)) out.push({ code: "edge", mm: r.edgeM * 1000, line: [e.a, e.b], closed: false, name: "tepi atap" });
  if (r.skylightM) for (const o of (layout.obstacles ?? []) as any[]) if (isVent(o))
    out.push({ code: "skylight", mm: r.skylightM * 1000, line: cornersOf(o), closed: true, name: o.label || "skylight" });
  if (r.hatchM) for (const p of pinsOf(layout)) if (p.kind === "access") out.push({ code: "hatch", mm: r.hatchM * 1000, line: [p, p], closed: false, name: "akses naik" });
  for (const l of roofLinesOf(layout)) if (l.kind === "firewall") out.push({ code: "wall", mm: (r.wallM ?? 0) * 1000, line: l.points, closed: false, name: "dinding api atau sambungan muai" });
  for (const l of roofLinesOf(layout)) if (l.kind === "gutter") out.push({ code: "gutter", mm: 0, line: l.points, closed: false, name: "talang" });
  return out;
}
/** The rule a module in this place would break, or null. A millimetre of rounding is not a breach. */
export function tooNear(box: TurnedBox, clear: Clear[]): Clear | null {
  if (!clear.length) return null;
  const c = cornersOf(box), reach = Math.hypot(box.w, box.h);
  return clear.find((k) => {
    // Far lines are skipped before the corners are measured.
    if (k.line.every((p, i) => { const q = k.line[(i + 1) % k.line.length]; return distance({ x: box.x + box.w / 2, y: box.y + box.h / 2 }, p, q) > k.mm + reach; })) return false;
    const d = apart(c, k.line, k.closed);
    return d < k.mm - 1 || d === 0;
  }) ?? null;
}

/** What placing modules on one roof has to respect. Empty for a roof whose rules a person set aside. */
export interface Guard { clear: Clear[]; lengthMm?: number; widthMm?: number; pathMm?: number; /** Lines of the purlins under the roof, as far as the survey gives them. */ purlins?: Array<[P, P]> }
/** Purlins of one roof as the survey gives them, also before it has any module. */
function purlinsUnder(layout: SavedLayout | null, segId: string): Array<[P, P]> {
  const s = visible(layout).find((x) => x.id === segId);
  if (!s) return [];
  const probe = { id: 1, x: s.polygon[0].x, y: s.polygon[0].y, w: 1, h: 1, rot: Number(s.rotation) || 0 }, frame = roofFrames({ ...layout, segments: [{ ...s, panels: [probe] }] } as SavedLayout).get(`${segId} 1`);
  return frame ? purlinLines(frame) : [];
}
export function guardOf(layout: SavedLayout | null, segId: string): Guard {
  const r = rulesOf(layout);
  if (r.waived?.[segId]) return { clear: [] };
  const purlins = purlinsUnder(layout, segId);
  return { clear: clearances(layout), ...(purlins.length && { purlins }), ...(r.pathM && r.maxArrayM && { pathMm: r.pathM * 1000, lengthMm: r.maxArrayM * 1000, widthMm: (r.maxWidthM ?? r.maxArrayM) * 1000 }) };
}
const CLEAR_TEXT: Record<ClearCode, (m: string) => string> = {
  edge: (m) => `lebih dekat dari ${m} ke tepi atap`, skylight: (m) => `lebih dekat dari ${m} ke skylight atau ventilasi asap`,
  hatch: (m) => `lebih dekat dari ${m} ke akses naik`, wall: (m) => `di atas atau lebih dekat dari ${m} ke dinding api atau sambungan muai`, gutter: () => "di atas talang",
};
export const clearText = (k: Pick<Clear, "code" | "mm">) => CLEAR_TEXT[k.code](`${num(k.mm / 1000, 2)} m`);

/** Modules closer together than `gapMm` are one block; sizes are measured along the first module's own axes. */
export function blocks(panels: TurnedBox[], gapMm: number): TurnedBox[][] {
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
/** Both sides of a block, longer first, along the block's own axes. */
export function sides(group: TurnedBox[]): { long: number; short: number; boxes: Array<{ x0: number; x1: number; y0: number; y1: number }>; box: { x0: number; x1: number; y0: number; y1: number } } {
  const rot = Number(group[0].rot) || 0, a = (-rot * Math.PI) / 180;
  const boxes = group.map((p) => { const f = levelled({ ...p, rot: (Number(p.rot) || 0) - rot }), cx = p.x + p.w / 2, cy = p.y + p.h / 2, x = cx * Math.cos(a) - cy * Math.sin(a), y = cx * Math.sin(a) + cy * Math.cos(a); return { x0: x - f.w / 2, x1: x + f.w / 2, y0: y - f.h / 2, y1: y + f.h / 2 }; });
  const box = boxes.reduce((m, q) => ({ x0: Math.min(m.x0, q.x0), x1: Math.max(m.x1, q.x1), y0: Math.min(m.y0, q.y0), y1: Math.max(m.y1, q.y1) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  return { long: Math.max(box.x1 - box.x0, box.y1 - box.y0), short: Math.min(box.x1 - box.x0, box.y1 - box.y0), boxes, box };
}

/** `bases` are the ballast or mounting bases on the plan, for the drainage distance. */
export function findings(layout: SavedLayout | null, bases: P[] = []): Finding[] {
  const r = rulesOf(layout), out: Finding[] = [];
  const clear = clearances(layout);
  if (!layout || (!clear.length && ![r.maxArrayM, r.pathM, r.fallM, r.padEdgeM, r.reachM].some(Boolean))) return out;
  // A roof set aside by a person, with a reason, is not listed as a breach.
  const segs = visible(layout).filter((s) => !r.waived?.[s.id]), edges = roofEdges(layout), panels = segs.flatMap((s) => s.panels ?? []) as TurnedBox[];
  const walkways = ((layout.walkways ?? []) as any[]).filter((w) => w.visible !== false);
  for (const code of ["edge", "skylight", "hatch", "wall", "gutter"] as const) {
    const own = clear.filter((k) => k.code === code), near = own.length ? panels.filter((p) => tooNear(p, own)) : [];
    if (near.length) out.push({ code, boxes: near, text: `${num(near.length)} modul ${clearText(own[0])}.` });
  }
  if (r.pathM && (r.maxArrayM || r.reachM)) {
    const groups = blocks(panels, r.pathM * 1000).map((g) => ({ g, s: sides(g) }));
    const long = r.maxArrayM ? groups.filter(({ s }) => s.long > r.maxArrayM! * 1000 + 1 || s.short > (r.maxWidthM ?? r.maxArrayM!) * 1000 + 1) : [];
    if (long.length) out.push({ code: "array", boxes: long.flatMap((x) => x.g), text: `${num(long.length)} blok modul lebih besar dari ${num(r.maxArrayM!, 1)} × ${num(r.maxWidthM ?? r.maxArrayM!, 1)} m tanpa jalur ${num(r.pathM, 2)} m, terpanjang ${num(Math.max(...long.map((x) => x.s.long)) / 1000, 1)} m.` });
    if (r.reachM) {
      const far = groups.flatMap(({ g, s }) => g.filter((_, i) => { const q = s.boxes[i]; return Math.min(q.x1 - s.box.x0, s.box.x1 - q.x0, q.y1 - s.box.y0, s.box.y1 - q.y0) > r.reachM! * 1000 + 1; }));
      if (far.length) out.push({ code: "reach", boxes: far, text: `${num(far.length)} modul lebih jauh dari ${num(r.reachM, 1)} m ke jalur atau tepi bloknya.` });
    }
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
