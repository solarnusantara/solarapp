// Everything a revision adds to a sheet: what differs from another revision, clouds, the superseded stamp
// and review comments. All of it is made of `Ent`s, so screen, PDF and DXF show the same.
import { PAPERS, type PaperName } from "../cad/paper";
import type { Shape } from "../redline";
import { FRAME, STRIP_X, TITLE } from "../cad/frame";
import { textW, type Ent, type Layer, type Pt, type View } from "../cad/pen";

export type Box = [number, number, number, number];

// Through thousandths first, so a stored sheet and a fresh one round the same way at a boundary.
const r1 = (v: number) => Math.round(Math.round(v * 1000) / 100);
function keyOf(e: Ent): string {
  const head = `${e.l}|${e.k}|`;
  if (e.k === "text") return `${head}${r1(e.x)},${r1(e.y)},${e.rot ?? 0},${e.t}`;
  if (e.k === "circle") return `${head}${r1(e.x)},${r1(e.y)},${r1(e.r)}`;
  if (e.k === "image") return `${head}${r1(e.x)},${r1(e.y)},${r1(e.w)},${r1(e.h)},${e.data.length},${e.data.slice(-32)}`;
  let s = head + (e.k === "line" && e.close ? "z" : "");
  for (const p of e.k === "line" ? e.pts : e.rings.flat()) s += `${r1(p.x)},${r1(p.y)};`;
  return s;
}

/** Layers that draw things on the roof, as opposed to lettering, dimensions and tables. */
const ROOF: ReadonlySet<Layer> = new Set(["BATAS_AREA", "TALANG", "SEGMEN", "PENGHALANG", "JALUR_JALAN", "PV_MODUL", "PV_BLOK", "STRING", "SISA_MODUL", "REL", "TIANG", "DUDUKAN", "INVERTER", "KABEL_AC", "KABEL_DC", "PE", "BONDING", "TALI_PENGAMAN", "PIPA_AIR", "TRAY_KABEL"]);
/** On the roof and in the drawing pane; the legend beside it uses the same layers. */
const onRoof = (e: Ent) => e.k !== "text" && e.k !== "image" && ROOF.has(e.l) && (e.k === "circle" ? [e] : e.k === "line" ? e.pts : e.rings.flat()).every((p) => p.x < STRIP_X - 4 && p.y < TITLE.y);

export interface Placed { ents: Ent[]; body: number; view: View; paper?: PaperName }
/**
 * Two versions of a sheet, ready to compare. A plan that grew is drawn at another scale or place; the old one is then
 * laid onto the new roof by its real coordinates, and only what is on the roof counts as changed.
 */
export function compareSheets(was: Placed | null, now: Placed | null): Diff {
  const a = was ? was.ents.slice(0, was.body) : [], b = now ? now.ents.slice(0, now.body) : [];
  const p = was?.view, q = now?.view;
  // On another paper size everything moved; a cloud around all of it would say nothing.
  if (was && now && (was.paper ?? "A3") !== (now.paper ?? "A3")) return { same: b, added: [], removed: [] };
  if (!p || !q || (p.scale === q.scale && p.px === q.px && p.py === q.py && p.mx === q.mx && p.my === q.my)) return diffEnts(a, b);
  const at = (c: Pt): Pt => ({ x: q.px + (p.mx + (c.x - p.px) * p.scale - q.mx) / q.scale, y: q.py + (p.my + (c.y - p.py) * p.scale - q.my) / q.scale });
  const moved = a.filter(onRoof).map((e): Ent => (e.k === "line" ? { ...e, pts: e.pts.map(at) } : e.k === "circle" ? { ...e, ...at(e), r: (e.r * p.scale) / q.scale } : e));
  const d = diffEnts(moved, b.filter(onRoof));
  return { same: [...d.same, ...b.filter((e) => !onRoof(e))], added: d.added, removed: d.removed };
}

export interface Diff { same: Ent[]; removed: Ent[]; added: Ent[] }
export function diffEnts(was: Ent[], now: Ent[]): Diff {
  const left = new Map<string, Ent[]>();
  for (const e of was) { const k = keyOf(e), at = left.get(k); if (at) at.push(e); else left.set(k, [e]); }
  const same: Ent[] = [], added: Ent[] = [];
  for (const e of now) { if (left.get(keyOf(e))?.pop()) same.push(e); else added.push(e); }
  return { same, added, removed: [...left.values()].flat() };
}
export const onLayer = (ents: Ent[], l: Layer): Ent[] => ents.map((e) => ({ ...e, l }));

const CELL = 5, NX = Math.ceil(PAPERS.A1.w / CELL), NY = Math.ceil(PAPERS.A1.h / CELL);
/** The areas of the paper where something changed, a few millimetres wider than the change. */
export function changedBoxes(ents: Ent[]): Box[] {
  const hit = new Uint8Array(NX * NY);
  const mark = (x: number, y: number) => { const i = Math.min(NX - 1, Math.max(0, Math.floor(x / CELL))), j = Math.min(NY - 1, Math.max(0, Math.floor(y / CELL))); hit[j * NX + i] = 1; };
  const area = (x0: number, y0: number, x1: number, y1: number) => { for (let x = x0; ; x += CELL) { for (let y = y0; ; y += CELL) { mark(Math.min(x, x1), Math.min(y, y1)); if (y >= y1) break; } if (x >= x1) break; } };
  // Lines are followed, not boxed: the border of a table must not cloud the whole table.
  const path = (pts: Pt[], close: boolean) => {
    for (let i = 0; i < pts.length - (close ? 0 : 1); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 2)));
      for (let k = 0; k <= n; k++) mark(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
    }
  };
  for (const e of ents) {
    if (e.k === "text") { const w = textW(e.t, e.h), x = e.x - (e.a === "m" ? w / 2 : e.a === "e" ? w : 0); if (e.rot) area(e.x - e.h, e.y - w / 2, e.x, e.y + w / 2); else area(x, e.y - e.h, x + w, e.y); }
    else if (e.k === "circle") area(e.x - e.r, e.y - e.r, e.x + e.r, e.y + e.r);
    else if (e.k === "image") area(e.x, e.y, e.x + e.w, e.y + e.h);
    else if (e.k === "line") path(e.pts, !!e.close);
    else for (const ring of e.rings) path(ring, true);
  }
  const seen = new Uint8Array(NX * NY), boxes: Box[] = [];
  for (let s = 0; s < hit.length; s++) {
    if (!hit[s] || seen[s]) continue;
    const todo = [s], cells: number[] = []; seen[s] = 1;
    while (todo.length) {
      const c = todo.pop()!, i = c % NX, j = (c - i) / NX;
      cells.push(c);
      // One empty cell between two changes still makes them one cloud.
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const u = i + dx, v = j + dy, k = v * NX + u;
        if (u >= 0 && u < NX && v >= 0 && v < NY && hit[k] && !seen[k]) { seen[k] = 1; todo.push(k); }
      }
    }
    cluster(cells, boxes);
  }
  // Boxes that run into each other are one, unless the one around both would take in much that did not change.
  const size = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < boxes.length; i++) for (let j = boxes.length - 1; j > i; j--) {
      const a = boxes[i], b = boxes[j], both: Box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3] && size(both) <= 1.3 * (size(a) + size(b))) { boxes[i] = both; boxes.splice(j, 1); merged = true; }
    }
  }
  return boxes;
}
/** Changes joined by a long line, or lying around something unchanged, are clouded part by part. */
function cluster(cells: number[], out: Box[]) {
  let x0 = NX, y0 = NY, x1 = 0, y1 = 0;
  for (const c of cells) { const i = c % NX, j = (c - i) / NX; x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i); y1 = Math.max(y1, j); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (Math.max(w, h) > 12 && cells.length < 0.35 * w * h) {
    const wide = w >= h, cut = wide ? x0 + (w >> 1) : y0 + (h >> 1), low: number[] = [], high: number[] = [];
    for (const c of cells) ((wide ? c % NX : Math.floor(c / NX)) < cut ? low : high).push(c);
    if (low.length && high.length) { cluster(low, out); cluster(high, out); return; }
  }
  out.push([Math.max(6, x0 * CELL - 1), Math.max(6, y0 * CELL - 1), Math.min(PAPERS.A1.w - 6, (x1 + 1) * CELL + 1), Math.min(PAPERS.A1.h - 6, (y1 + 1) * CELL + 1)]);
}

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Arcs bulging outwards along a box, as a polyline so that DXF has them too. */
export function cloudPts([x0, y0, x1, y1]: Box, arc = 6): Pt[] {
  const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], out: Pt[] = [];
  for (let side = 0; side < 4; side++) {
    const [[ax, ay], [bx, by]] = [c[side], c[side + 1]], len = Math.hypot(bx - ax, by - ay) || 1, n = Math.max(1, Math.round(len / arc)), ux = (bx - ax) / len, uy = (by - ay) / len, step = len / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) {
      const t = (k / 6) * Math.PI, along = i * step + (step / 2) * (1 - Math.cos(t)), out_ = (step / 3) * Math.sin(t);
      out.push({ x: r2(ax + ux * along + uy * out_), y: r2(ay + uy * along - ux * out_) });
    }
  }
  return out;
}
/** A cloud with the revision in a triangle at its corner. */
export function cloudEnts(box: Box, label: string): Ent[] {
  const x = Math.min(box[2] + 1, FRAME.x1 - 5), y = Math.max(box[1] - 1, 15);
  return [{ k: "line", l: "REVISI", pts: cloudPts(box), close: true },
    { k: "line", l: "REVISI", pts: [{ x, y: y - 4 }, { x: x + 4, y: y + 2.5 }, { x: x - 4, y: y + 2.5 }], close: true, fill: "#fff" },
    { k: "text", l: "REVISI", x, y: y + 1.6, h: 2.2, t: label, a: "m", b: true }];
}

/** Across the drawing, so an old print cannot be mistaken for the current one. */
export function supersededEnts(rev: string): Ent[] {
  const t = `DIGANTIKAN revisi ${rev}`, w = textW(t, 9) / 2 + 6, x = 165, y = 110;
  return [{ k: "line", l: "CAP", close: true, fill: "#fff", pts: [{ x: x - w, y: y - 14 }, { x: x + w, y: y - 14 }, { x: x + w, y: y + 5 }, { x: x - w, y: y + 5 }] },
    { k: "text", l: "CAP", x, y, h: 9, t, a: "m", b: true }];
}

export interface Mark { n: number; area: [number, number] | Box; ink?: number[]; shape?: Shape; text?: string }

const RED = "#be123c";
/** The lettering, leader, dimension or stamp of a comment. `k` is the size of its paper against A3. */
export function shapeEnts(shape: Shape, words: string, k = 1): Ent[] {
  const at: Pt[] = Array.from({ length: shape.pts.length / 2 }, (_, i) => ({ x: shape.pts[2 * i] * k, y: shape.pts[2 * i + 1] * k }));
  const line = (pts: Pt[], close = false, fill?: string): Ent => ({ k: "line", l: "KOMENTAR", pts, ...(close && { close }), ...(fill && { fill }) });
  const say = (x: number, y: number, t: string, a?: "m" | "e"): Ent => ({ k: "text", l: "KOMENTAR", x, y, h: 3 * k, t, b: true, clear: true, ...(a && { a }) });
  const head = (tip: Pt, from: Pt): Ent => {
    const l = Math.hypot(tip.x - from.x, tip.y - from.y) || 1, u = ((tip.x - from.x) / l) * k, v = ((tip.y - from.y) / l) * k;
    return line([tip, { x: tip.x - 3 * u - v, y: tip.y - 3 * v + u }, { x: tip.x - 3 * u + v, y: tip.y - 3 * v - u }], true, RED);
  };
  const said = words.split("\n")[0].slice(0, 80);
  if (shape.k === "text") return [say(at[0].x + 5 * k, at[0].y + 1.2 * k, said)];
  if (shape.k === "stamp") {
    const t = shape.stamp ?? said, w = (textW(t, 3.6) + 6) * k, x = at[0].x + 5 * k, y = at[0].y - 4 * k;
    return [line([{ x, y }, { x: x + w, y }, { x: x + w, y: y + 8 * k }, { x, y: y + 8 * k }], true, "#fff"), { k: "text", l: "KOMENTAR", x: x + w / 2, y: y + 5.8 * k, h: 3.6 * k, t, a: "m", b: true }];
  }
  if (shape.k === "arrow") {
    const end = at.at(-1)!, left = at[at.length - 2].x >= end.x;
    return [line(at), head(at[0], at[1]), say(end.x + (left ? -5 : 5) * k, end.y + 1.2 * k, said, left ? "e" : undefined)];
  }
  const [a, b, c] = at, len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, off = (c.x - a.x) * nx + (c.y - a.y) * ny;
  const p = { x: a.x + nx * off, y: a.y + ny * off }, q = { x: b.x + nx * off, y: b.y + ny * off };
  return [line([a, p]), line([b, q]), line([p, q]), head(p, q), head(q, p), say((p.x + q.x) / 2, (p.y + q.y) / 2 - 1.5 * k, said, "m")];
}
/** Numbered pins and clouds of review comments. */
export function markEnts(marks: Mark[]): Ent[] {
  return marks.flatMap(({ n, area: a, ink, shape, text }): Ent[] => [
    ...(shape ? shapeEnts(shape, text ?? "") : []),
    ...(ink ? [{ k: "line" as const, l: "KOMENTAR" as const, pts: Array.from({ length: ink.length / 2 }, (_, i) => ({ x: ink[2 * i], y: ink[2 * i + 1] })) }] : []),
    ...(a.length === 4 && !ink ? [{ k: "line" as const, l: "KOMENTAR" as const, pts: cloudPts(a), close: true }] : []),
    { k: "circle", l: "KOMENTAR", x: a[0], y: a[1], r: 3.4, fill: "#fff" },
    { k: "text", l: "KOMENTAR", x: a[0], y: a[1] + 1.2, h: 2.4, t: String(n), a: "m", b: true },
  ]);
}
