// The free drawing and the modules of an edited layout DXF. Every drawn object is exported once on a layer of
// its own and read back with the same reader, so arcs, dimensions and hatches are compared like with like.
import { cadName, toDxf } from "../cad/dxfOut";
import { PAPER_VIEW, Pen } from "../cad/pen";
import { parseDxf, type DxfDrawing } from "../dxf";
import { singleLine } from "../dxfText";
import { drawn } from "../draw/emit";
import { emitCad } from "../cad/emitCad";
import { layerOf, type Layer, type Obj, type Pt, type World } from "../draw/model";
import { corners, type TurnedBox } from "../../pv/turned";

/** Closer than this is the same point: the export rounds to 0.001 mm, other programs may round more. */
export const NEAR = 2;

export interface Shape { pts: Pt[]; text?: string; round?: [number, number, number]; h?: number; rot?: number; layer: string; used?: boolean }

export const boxOf = (p: Pt[]) => {
  let x = Infinity, y = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of p) { x = Math.min(x, q.x); y = Math.min(y, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  return { x, y, w: x1 - x, h: y1 - y, cx: (x + x1) / 2, cy: (y + y1) / 2 };
};
export const near = (a: Pt, b: Pt) => Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR;
/** The same outline, wherever it starts and whichever way it runs. */
export const sameRing = (a: Pt[], b: Pt[]) => a.every((p) => b.some((q) => near(p, q))) && b.every((q) => a.some((p) => near(p, q)));

/** Lines and texts of a file in canvas millimetres: y points up in CAD and down here. */
export function shapesOf(d: DxfDrawing): Shape[] {
  const k = d.mmPerUnit ?? 1, at = (x: number, y: number): Pt => ({ x: x * k, y: 0 - y * k });
  return [
    ...d.paths.map((p): Shape => ({ layer: singleLine(p.layer).toUpperCase(), pts: p.pts.map(([x, y]) => at(x, y)), ...(p.round && { round: [p.round[0] * k, 0 - p.round[1] * k, p.round[2] * k] }) })),
    ...d.texts.map((t): Shape => ({ layer: singleLine(t.layer).toUpperCase(), pts: [at(t.x, t.y)], text: t.t, h: t.h * k, rot: 0 - t.rot })),
  ];
}

const sizeKey = (s: Shape, i = 0, j = 0) => { if (s.text !== undefined) return `t${s.text}`; const b = boxOf(s.pts); return `${s.pts.length},${Math.round(b.w / 10) + i},${Math.round(b.h / 10) + j}`; };
/** Shapes found again by their size, so a drawing of thousands of lines is not searched end to end. */
class Pool {
  private by = new Map<string, Shape[]>();
  constructor(list: Shape[]) { for (const s of list) { const k = sizeKey(s); const l = this.by.get(k); if (l) l.push(s); else this.by.set(k, [s]); } }
  alike(s: Shape): Shape[] {
    if (s.text !== undefined) return this.by.get(sizeKey(s)) ?? [];
    return [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => this.by.get(sizeKey(s, i, j)) ?? []));
  }
  /** The unused shape lying where `s` moved by `d` would lie. */
  find(s: Shape, dx = 0, dy = 0, taken?: Set<Shape>): Shape | undefined {
    const b = boxOf(s.pts), pts = s.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    return this.alike(s).find((c) => { if (c.used || taken?.has(c)) return false; const o = boxOf(c.pts); return Math.abs(o.cx - b.cx - dx) <= NEAR && Math.abs(o.cy - b.cy - dy) <= NEAR && sameRing(pts, c.pts); });
  }
}

export interface DrawChange {
  key: string; kind: "draw"; how: "moved" | "reshaped" | "added" | "removed" | "unmatched";
  name: string; id?: string; dx: number; dy: number;
  /** New or changed objects, ready to store. */
  objects?: Obj[]; layer?: Layer;
  wasAll?: Pt[][]; nowAll?: Pt[][]; reason?: string;
}

const KIND: Record<Obj["t"], string> = { line: "Garis", circle: "Lingkaran", arc: "Busur", text: "Tulisan", leader: "Penunjuk", dim: "Ukuran", hatch: "Arsir", insert: "Simbol", table: "Tabel", wipe: "Penutup" };
/** More new shapes than this on one layer are listed as one. */
const GROUP = 40;

/** Each drawn object as the shapes its export reads back as. */
function baseline(w: World): Array<{ o: Obj; layer: Layer; shapes: Shape[] }> {
  const list = drawn(w);
  if (!list.length) return [];
  const p = new Pen();
  list.forEach((o, i) => { const from = p.ents.length; emitCad(p, w, [o], 100); for (let n = from; n < p.ents.length; n++) p.ents[n] = { ...p.ents[n], as: { name: `~${i}`, aci: 7 } }; });
  // The reader refuses a file without a line that has both width and height.
  p.ents.push({ k: "line", l: "GAMBAR", pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] });
  const by = new Map<string, Shape[]>();
  for (const s of shapesOf(parseDxf(toDxf(p.ents, PAPER_VIEW, 100)))) { const l = by.get(s.layer); if (l) l.push(s); else by.set(s.layer, [s]); }
  return list.map((o, i) => ({ o, layer: layerOf(w, o.layer), shapes: by.get(`~${i}`) ?? [] }));
}

/** The object a new or reshaped line, circle or text becomes. */
function objectFrom(s: Shape, id: string, layer: string, was?: Obj): Obj {
  const base = was ? { id: was.id, layer: was.layer, line: was.line, weight: was.weight, z: was.z } : { id, layer };
  if (s.text !== undefined) return { ...base, t: "text", at: s.pts[0], text: s.text, h: was?.t === "text" ? was.h : Math.round((s.h ?? 250) / 10) / 10, ...(was?.t === "text" && was.rh && { rh: was.rh }), ...(s.rot ? { rot: s.rot } : {}) };
  const closed = s.pts.length > 2 && near(s.pts[0], s.pts[s.pts.length - 1]);
  if (s.round) {
    const [cx, cy, r] = s.round, c = { x: cx, y: cy }, deg = (p: Pt) => (((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI) + 360) % 360;
    if (closed) return { ...base, t: "circle", c, r };
    // The file runs it against the clock, the canvas with it.
    const a0 = deg(s.pts[s.pts.length - 1]);
    return { ...base, t: "arc", c, r, a0, sweep: (deg(s.pts[0]) - a0 + 360) % 360 };
  }
  return { ...base, t: "line", pts: closed ? s.pts.slice(0, -1) : s.pts, ...(closed && { closed: true }) };
}

export function compareDraw(theirs: Shape[], w: World, system: Set<string>, newId: () => string): DrawChange[] {
  const mine = baseline(w).filter((m) => m.shapes.length);
  const pools = new Map<string, Shape[]>();
  for (const s of theirs) { const l = pools.get(s.layer); if (l) l.push(s); else pools.set(s.layer, [s]); }
  const pool = new Map([...pools].map(([k, v]) => [k, new Pool(v)]));
  const nameOf = (l: Layer) => cadName(l.name).toUpperCase() || "GAMBAR";
  const out: DrawChange[] = [], change = (m: (typeof mine)[number], c: Partial<DrawChange> & Pick<DrawChange, "how">) =>
    out.push({ key: `draw-${m.o.id}`, kind: "draw", name: `${KIND[m.o.t]} di ${m.layer.name}`, id: m.o.id, dx: 0, dy: 0, wasAll: m.shapes.map((s) => s.pts), ...c });

  // What did not move first, so nothing that moved takes its place.
  let left = mine.filter((m) => {
    const p = pool.get(nameOf(m.layer)), taken = new Set<Shape>();
    const all = !!p && m.shapes.every((s) => { const hit = p.find(s, 0, 0, taken); if (hit) taken.add(hit); return !!hit; });
    if (all) for (const s of taken) s.used = true;
    return !all;
  });
  left = left.filter((m) => {
    const p = pool.get(nameOf(m.layer));
    if (!p) return true;
    const lead = m.shapes.reduce((a, b) => (boxOf(b.pts).w + boxOf(b.pts).h > boxOf(a.pts).w + boxOf(a.pts).h ? b : a)), from = boxOf(lead.pts);
    const tries = p.alike(lead).filter((c) => !c.used).map((c) => { const to = boxOf(c.pts); return { dx: to.cx - from.cx, dy: to.cy - from.cy }; }).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
    for (const { dx, dy } of tries) {
      const taken = new Set<Shape>();
      if (!m.shapes.every((s) => { const hit = p.find(s, dx, dy, taken); if (hit) taken.add(hit); return !!hit; })) continue;
      for (const s of taken) s.used = true;
      change(m, { how: "moved", dx, dy, nowAll: [...taken].map((s) => s.pts) });
      return false;
    }
    return true;
  });
  for (const m of left) {
    const here = pools.get(nameOf(m.layer)) ?? [];
    if (m.shapes.length === 1 && (m.o.t === "line" || m.o.t === "circle" || m.o.t === "arc" || m.o.t === "text")) {
      const s = m.shapes[0], a = boxOf(s.pts);
      // What lies where it was, of the same sort: the object, edited.
      const reach = Math.max(a.w, a.h, m.o.t === "text" ? 500 : 0);
      let best: Shape | null = null, far = reach;
      for (const c of here) { if (c.used || (c.text === undefined) !== (s.text === undefined)) continue; const b = boxOf(c.pts), d = Math.hypot(b.cx - a.cx, b.cy - a.cy); if (d <= far) { best = c; far = d; } }
      if (best) { best.used = true; change(m, { how: "reshaped", objects: [objectFrom(best, "", "", m.o)], nowAll: [best.pts] }); continue; }
      change(m, { how: "removed" });
      continue;
    }
    const p = pool.get(nameOf(m.layer)), same = p ? m.shapes.flatMap((s) => { const hit = p.find(s); if (hit) hit.used = true; return hit ? [hit] : []; }) : [];
    if (same.length) change(m, { how: "unmatched", reason: "Sebagian garisnya diubah. DXF tidak menyimpan bentuk aslinya, jadi ubah objek ini di sini." });
    else change(m, { how: "removed" });
  }

  // What is left on a drawing layer, or on a layer the export never had, is new.
  const drawingLayers = new Map(Object.values(w.drawLayers).map((l) => [nameOf(l), l]));
  for (const [name, list] of pools) {
    const fresh = list.filter((s) => !s.used && (drawingLayers.has(name) || mine.some((m) => nameOf(m.layer) === name) || !system.has(name)));
    if (!fresh.length) continue;
    const known = drawingLayers.get(name) ?? (name === "GAMBAR" || name === "0" ? w.drawLayers["0"] : undefined);
    const layer: Layer | undefined = known || name === "GAMBAR" || name === "0" ? undefined : { id: newId(), name: name.slice(0, 40), color: 7, line: "solid", visible: true, locked: false };
    const into = known?.id ?? layer?.id ?? "0", make = (s: Shape) => objectFrom(s, newId(), into);
    const add = (shapes: Shape[], key: string, label: string) => out.push({ key, kind: "draw", how: "added", name: label, dx: 0, dy: 0, objects: shapes.map(make), layer, nowAll: shapes.map((s) => s.pts) });
    if (fresh.length > GROUP) add(fresh, `draw-baru-${name}`, `${fresh.length.toLocaleString("id-ID")} objek baru di ${name}`);
    else fresh.forEach((s, i) => add([s], `draw-baru-${name}-${i}`, `${s.text !== undefined ? "Tulisan" : s.round ? "Lingkaran atau busur" : "Garis"} baru di ${known?.name ?? name}`));
  }
  return out;
}

export interface ModuleSegment { id: string; name: string; visible?: boolean; polygon: Pt[]; panels: Array<TurnedBox & { id: number }> }
export interface ModuleChange {
  key: string; kind: "module"; how: "moved" | "added" | "removed" | "unmatched";
  name: string; segment: string; dx: number; dy: number;
  /** Modules concerned: their ids, or for new ones the middle of each. */
  ids: number[]; at?: Pt[];
  wasAll?: Pt[][]; nowAll?: Pt[][]; reason?: string;
}

const sides = (p: Pt[]) => { const a = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), b = Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y); return a < b ? [a, b] : [b, a]; };
const sameSize = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) <= 5 && Math.abs(a[1] - b[1]) <= 5;
const inside = (p: Pt, ring: Pt[]) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; } return on; };

export function compareModules(theirs: Shape[], segments: ModuleSegment[]): ModuleChange[] {
  const rings = theirs.filter((s) => s.layer === "PV_MODUL" && s.pts.length === 5 && near(s.pts[0], s.pts[4])).map((s) => { const pts = s.pts.slice(0, 4), b = boxOf(pts); return { pts, b, size: sides(pts), used: false }; });
  const cell = (x: number, y: number) => `${Math.round(x / 20)},${Math.round(y / 20)}`, grid = new Map<string, typeof rings>();
  for (const r of rings) { const k = cell(r.b.cx, r.b.cy), l = grid.get(k); if (l) l.push(r); else grid.set(k, [r]); }
  const lost: Array<{ seg: ModuleSegment; id: number; pts: Pt[]; size: number[] }> = [];
  for (const seg of segments) if (seg.visible !== false) for (const p of seg.panels) {
    const pts = corners(p), b = boxOf(pts), size = sides(pts);
    let hit: (typeof rings)[number] | undefined;
    for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) hit = grid.get(cell(b.cx + i * 20, b.cy + j * 20))?.find((r) => !r.used && sameSize(r.size, size) && Math.abs(r.b.cx - b.cx) <= NEAR * 3 && Math.abs(r.b.cy - b.cy) <= NEAR * 3);
    if (hit) hit.used = true; else lost.push({ seg, id: p.id, pts, size });
  }
  const groups = new Map<string, ModuleChange>(), group = (key: string, c: ModuleChange) => groups.get(key) ?? (groups.set(key, c), c);
  const short = (s: ModuleSegment) => s.name.split(" (")[0];
  const free = rings.filter((r) => !r.used);
  for (const m of lost) {
    const a = boxOf(m.pts);
    let best: (typeof rings)[number] | undefined, far = Infinity;
    for (const r of free) { if (r.used || !sameSize(r.size, m.size)) continue; const d = (r.b.cx - a.cx) ** 2 + (r.b.cy - a.cy) ** 2; if (d < far) { best = r; far = d; } }
    if (best) best.used = true;
    const dx = best ? Math.round(best.b.cx - a.cx) : 0, dy = best ? Math.round(best.b.cy - a.cy) : 0, how = best ? "moved" : "removed";
    const c = group(`${how}-${m.seg.id}-${dx}-${dy}`, { key: `module-${how}-${m.seg.id}-${dx}-${dy}`, kind: "module", how, name: short(m.seg), segment: m.seg.id, dx, dy, ids: [], wasAll: [], nowAll: [] });
    c.ids.push(m.id); c.wasAll!.push(m.pts); if (best) c.nowAll!.push(best.pts);
  }
  for (const r of rings) {
    if (r.used) continue;
    const at = { x: r.b.cx, y: r.b.cy };
    const seg = segments.find((s) => s.visible !== false && s.panels.length && sameSize(sides(corners(s.panels[0])), r.size) && inside(at, s.polygon));
    const key = seg ? `added-${seg.id}` : "added-out";
    const c = group(key, seg ? { key: `module-${key}`, kind: "module", how: "added", name: short(seg), segment: seg.id, dx: 0, dy: 0, ids: [], at: [], nowAll: [] }
      : { key: `module-${key}`, kind: "module", how: "unmatched", name: "Modul baru", segment: "", dx: 0, dy: 0, ids: [], at: [], nowAll: [], reason: "Di luar area, atau ukurannya lain dari modul area itu. Buat areanya dulu, atau tambah modul di layout." });
    c.at!.push(at); c.nowAll!.push(r.pts);
  }
  return [...groups.values()];
}
