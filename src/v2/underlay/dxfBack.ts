// An exported layout DXF comes back after somebody else edited it. Obstacles, walkways and areas are found
// again by their outlines, the differences listed, and the chosen ones applied to the design.
import type { DxfDrawing } from "../dxf";
import { grow, outlineOf, shapeFrom, type Pt, type Shaped } from "../../pv/shape";
import { corners, type TurnedBox } from "../../pv/turned";

export interface Box extends Shaped { id: number | string; label?: string; visible?: boolean }
export interface Parts { obstacles: Box[]; walkways: Box[]; segments: Array<{ id: string; name: string; visible?: boolean; polygon: Pt[]; panels: TurnedBox[] }> }
export type Kind = "obstacle" | "walkway" | "area";
export interface Change {
  key: string; kind: Kind; how: "moved" | "reshaped" | "added" | "removed";
  name: string; id?: number | string;
  was?: Pt[]; now?: Pt[];
  /** Radius, when the new outline is a true circle. */
  round?: boolean;
  dx: number; dy: number;
}
export interface Found { changes: Change[]; same: number; /** What differs but is not applied from here. */ notes: string[] }

const LAYER: Record<Kind, string> = { obstacle: "PENGHALANG", walkway: "JALUR_JALAN", area: "SEGMEN" };
/** Closer than this is the same point: the export rounds to 0.001 mm, other programs may round more. */
const NEAR = 2;

interface Ring { pts: Pt[]; round?: boolean; used?: boolean }
const boxOf = (p: Pt[]) => {
  const x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y));
  const w = Math.max(...p.map((q) => q.x)) - x, h = Math.max(...p.map((q) => q.y)) - y;
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
};
const near = (a: Pt, b: Pt) => Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR;
/** The same outline, wherever it starts and whichever way it runs. */
const sameRing = (a: Pt[], b: Pt[]) => a.every((p) => b.some((q) => near(p, q))) && b.every((q) => a.some((p) => near(p, q)));

/** Closed outlines of one layer. Lines that another program has taken apart are joined end to end. */
export function ringsOf(d: DxfDrawing, layer: string): Ring[] {
  const k = d.mmPerUnit ?? 1, out: Ring[] = [], open: Pt[][] = [];
  for (const path of d.paths) {
    if (path.layer.toUpperCase() !== layer) continue;
    // y points up in CAD and down on the canvas.
    const pts = path.pts.map(([x, y]) => ({ x: x * k, y: 0 - y * k }));
    const closed = pts.length > 2 && near(pts[0], pts[pts.length - 1]);
    if (closed) out.push({ pts: pts.slice(0, -1), ...(path.round && { round: true }) }); else open.push(pts);
  }
  while (open.length) {
    let chain = open.pop()!;
    for (let grew = true; grew && !(chain.length > 2 && near(chain[0], chain[chain.length - 1]));) {
      grew = false;
      const end = chain[chain.length - 1];
      const i = open.findIndex((o) => near(o[0], end) || near(o[o.length - 1], end));
      if (i >= 0) { const [o] = open.splice(i, 1); chain = chain.concat((near(o[0], end) ? o : [...o].reverse()).slice(1)); grew = true; }
    }
    if (chain.length > 3 && near(chain[0], chain[chain.length - 1])) out.push({ pts: chain.slice(0, -1) });
  }
  return out;
}

/**
 * The export draws the free strip around an obstacle on the walkway layer, so it is not a walkway: neither
 * where the obstacle stands now, nor where it went together with its strip.
 */
function isStrip(r: Ring, d: DxfDrawing, now: Parts): boolean {
  const a = boxOf(r.pts);
  const around = (pts: Pt[], by: number) => { const b = boxOf(grow(pts, by)); return Math.abs(a.cx - b.cx) <= NEAR * 4 && Math.abs(a.cy - b.cy) <= NEAR * 4 && Math.abs(a.w - b.w) <= NEAR * 8 && Math.abs(a.h - b.h) <= NEAR * 8; };
  const obstacles = [...now.obstacles.map(outlineOf), ...ringsOf(d, LAYER.obstacle).map((q) => q.pts)];
  return now.obstacles.some((o) => o.clearMm && obstacles.some((pts) => around(pts, o.clearMm!)));
}

export function compare(d: DxfDrawing, now: Parts): Found {
  const shown = <T extends { visible?: boolean }>(l: T[]) => l.filter((x) => x.visible !== false);
  const mine: Record<Kind, Array<{ id: number | string; name: string; pts: Pt[] }>> = {
    obstacle: shown(now.obstacles).map((o) => ({ id: o.id, name: o.label || "Penghalang", pts: outlineOf(o) })),
    walkway: shown(now.walkways).map((o) => ({ id: o.id, name: o.label || "Jalur jalan", pts: corners(o) })),
    area: shown(now.segments).filter((s) => s.polygon.length > 2).map((s) => ({ id: s.id, name: s.name.split(" (")[0], pts: s.polygon })),
  };
  if (!Object.values(LAYER).some((l) => d.paths.some((p) => p.layer.toUpperCase() === l))) throw new Error("Berkas ini bukan ekspor layout: layer SEGMEN, PENGHALANG, dan JALUR_JALAN tidak ada. Ekspor DXF dari sini, edit, lalu masukkan lagi.");
  const changes: Change[] = [];
  let same = 0;
  for (const kind of ["obstacle", "walkway", "area"] as Kind[]) {
    let rings = ringsOf(d, LAYER[kind]);
    if (kind === "walkway") rings = rings.filter((r) => !isStrip(r, d, now));
    let left = mine[kind].filter((m) => {
      const hit = rings.find((r) => !r.used && (r.round ? (() => { const a = boxOf(m.pts), b = boxOf(r.pts); return Math.abs(a.cx - b.cx) <= NEAR && Math.abs(a.cy - b.cy) <= NEAR && Math.abs(a.w - b.w) <= NEAR * 4; })() : sameRing(m.pts, r.pts)));
      if (hit) { hit.used = true; same++; }
      return !hit;
    });
    const pair = (m: { id: number | string; name: string; pts: Pt[] }, r: Ring) => {
      r.used = true;
      const a = boxOf(m.pts), b = boxOf(r.pts), dx = b.cx - a.cx, dy = b.cy - a.cy;
      const moved = Math.abs(a.w - b.w) <= NEAR * 4 && Math.abs(a.h - b.h) <= NEAR * 4 && sameRing(m.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })), r.pts);
      changes.push({ key: `${kind}-${m.id}`, kind, how: moved || (r.round && Math.abs(a.w - b.w) <= NEAR * 4) ? "moved" : "reshaped", name: m.name, id: m.id, was: m.pts, now: r.pts, round: r.round, dx, dy });
    };
    // Same size first, nearest first; then whatever still lies where something stood.
    for (const fits of [(a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) => Math.abs(a.w - b.w) <= a.w * 0.02 + NEAR && Math.abs(a.h - b.h) <= a.h * 0.02 + NEAR,
      (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) => Math.hypot(a.cx - b.cx, a.cy - b.cy) <= Math.max(a.w, a.h, b.w, b.h)]) {
      const pairs = left.flatMap((m) => rings.filter((r) => !r.used && fits(boxOf(m.pts), boxOf(r.pts))).map((r) => { const a = boxOf(m.pts), b = boxOf(r.pts); return { m, r, far: Math.hypot(a.cx - b.cx, a.cy - b.cy) }; })).sort((a, b) => a.far - b.far);
      for (const { m, r } of pairs) if (!r.used && left.includes(m)) { pair(m, r); left = left.filter((x) => x !== m); }
    }
    for (const m of left) changes.push({ key: `${kind}-${m.id}`, kind, how: "removed", name: m.name, id: m.id, was: m.pts, dx: 0, dy: 0 });
    rings.filter((r) => !r.used).forEach((r, i) => changes.push({ key: `${kind}-baru-${i}`, kind, how: "added", name: kind === "obstacle" ? "Penghalang baru" : kind === "walkway" ? "Jalur baru" : "Area baru", now: r.pts, round: r.round, dx: 0, dy: 0 }));
  }
  const notes: string[] = [];
  const modules = shown(now.segments).flatMap((s) => s.panels), theirs = ringsOf(d, "PV_MODUL");
  if (modules.length || theirs.length) {
    const at = new Set(theirs.map((r) => { const b = boxOf(r.pts); return `${Math.round(b.cx / 20)},${Math.round(b.cy / 20)}`; }));
    const gone = modules.filter((m) => { const b = boxOf(corners(m)); return ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => at.has(`${Math.round(b.cx / 20) + i},${Math.round(b.cy / 20) + j}`))); }).length;
    if (gone || theirs.length !== modules.length) notes.push(`Modul di DXF berbeda (${gone} dipindah atau dihapus, ${theirs.length} di berkas, ${modules.length} di layout). Modul tidak diubah dari sini.`);
  }
  // A new area needs a module type and settings of its own, which a DXF does not carry.
  if (changes.some((c) => c.kind === "area" && c.how === "added")) notes.push("Area baru tidak diterapkan. Gambar dengan alat Area di atasnya.");
  if (changes.some((c) => c.kind === "area" && c.how === "removed")) notes.push("Area yang hilang tidak dihapus dari sini. Hapus dari daftar Objek bila memang dibuang.");
  return { changes, same, notes };
}

export const canApply = (c: Change) => !(c.kind === "area" && (c.how === "added" || c.how === "removed"));

const metres = (mm: number) => (Math.abs(mm) / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 });
export function say(c: Change): string {
  if (c.how === "added" || c.how === "removed") {
    const b = boxOf((c.now ?? c.was)!);
    return `${c.how === "added" ? "Baru" : "Dihapus"}, ${metres(b.w)} × ${metres(b.h)} m`;
  }
  const way = [Math.abs(c.dx) > NEAR && `${metres(c.dx)} m ke ${c.dx > 0 ? "kanan" : "kiri"}`, Math.abs(c.dy) > NEAR && `${metres(c.dy)} m ke ${c.dy > 0 ? "bawah" : "atas"}`].filter(Boolean).join(", ");
  if (c.how === "moved") return `Dipindah ${way}`;
  const a = boxOf(c.was!), b = boxOf(c.now!);
  return `Bentuk berubah, ${metres(a.w)} × ${metres(a.h)} m menjadi ${metres(b.w)} × ${metres(b.h)} m`;
}

/** A box read from a new outline: a plain rectangle, a circle, or a free shape. */
function shaped(pts: Pt[], round?: boolean): Shaped {
  const b = boxOf(pts), r = (v: number) => Math.round(v);
  const box = { x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h) };
  if (round) return { ...box, shape: "circle", pts: undefined, rot: undefined } as Shaped;
  const plain = pts.length === 4 && pts.every((p) => (Math.abs(p.x - b.x) <= NEAR || Math.abs(p.x - b.x - b.w) <= NEAR) && (Math.abs(p.y - b.y) <= NEAR || Math.abs(p.y - b.y - b.h) <= NEAR));
  return plain ? { ...box, shape: undefined, pts: undefined, rot: undefined } as Shaped : { ...shapeFrom(pts), rot: undefined } as Shaped;
}

export function applyChanges<P extends Parts>(now: P, chosen: Change[], stamp = Date.now()): Pick<P, "obstacles" | "walkways" | "segments"> {
  let { obstacles, walkways, segments } = now as Parts;
  chosen.filter(canApply).forEach((c, i) => {
    if (c.kind === "area") {
      segments = segments.map((s) => (s.id === c.id ? { ...s, polygon: c.now!.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) } : s));
      return;
    }
    const edit = (list: Box[]): Box[] => {
      if (c.how === "removed") return list.filter((o) => o.id !== c.id);
      if (c.how === "added") {
        const box = c.kind === "obstacle" ? { id: stamp + i, label: "Dari DXF", ...shaped(c.now!, c.round) } : { id: `jalur-dxf-${stamp}-${i}`, label: "Dari DXF", ...boxOf(c.now!) };
        const { cx: _x, cy: _y, ...clean } = box as Box & { cx?: number; cy?: number };
        return [...list, clean as Box];
      }
      // A move keeps the shape and turn it has; only a new outline replaces them.
      return list.map((o) => (o.id !== c.id ? o : c.how === "moved" ? { ...o, x: Math.round(o.x + c.dx), y: Math.round(o.y + c.dy) } : { ...o, ...shaped(c.now!, c.round) }));
    };
    if (c.kind === "obstacle") obstacles = edit(obstacles); else walkways = edit(walkways);
  });
  return { obstacles, walkways, segments } as Pick<P, "obstacles" | "walkways" | "segments">;
}
