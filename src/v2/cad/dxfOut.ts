// DXF in the format of AutoCAD 2000, which AutoCAD and every program beside it opens. What a drafter would have drawn as one
// thing leaves as one thing: a module is a block, a dimension a dimension, an outline one polyline. The roof stands in the
// model at true size; the frame, legend and tables stand on the sheet, which looks at the roof through a viewport.
import { PAPERS, type PaperName } from "./paper";
import { pointsIn } from "./emitCad";
import { LAYERS, type CadTag, type Dim, type Ent, type Layer, type Pt, type View } from "./pen";

type Code = string | number;
const TYPES: Record<string, string> = {};
for (const [name, l] of Object.entries(LAYERS)) if ("dash" in l) TYPES[name] = `GARIS_${name}`;
/** The file is written in ASCII; any other letter goes as its number, which CAD programs turn back into the letter. */
const say = (t: string) => t.replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
const r = (v: number) => Number(v.toFixed(3)) + 0;
/** Pen widths a CAD file can hold, in hundredths of a millimetre. */
const WIDTHS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
const width = (mm: number) => WIDTHS.reduce((a, b) => (Math.abs(b - mm * 100) < Math.abs(a - mm * 100) ? b : a));
const STYLE = "TEKNIK";

const pointsOf = (e: Ent): Pt[] => (e.k === "image" ? [{ x: e.x, y: e.y }, { x: e.x + e.w, y: e.y + e.h }] : e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : e.k === "circle" ? [{ x: e.x - e.r, y: e.y - e.r }, { x: e.x + e.r, y: e.y + e.r }] : [e]);
/** Name of the layer in the file: a person's own one, without the signs CAD does not allow. */
export const cadName = (name: string): string => name.replace(/[<>/\\":;?*|=,']/g, "_").trim();
const layerName = (e: Ent): string => (e.as ? cadName(e.as.name) || e.l : e.l);
interface Space { block: string; paper: boolean; at: (p: Pt) => [number, number]; k: number; /** Inside a symbol: shapes go on layer 0 and take the layer and colour of the insert, because one definition serves every copy. */ inner?: boolean; flip?: boolean }
const deg = (rad: number) => (((rad * 180) / Math.PI) % 360 + 360) % 360;
const blockName = (name: string) => `S_${say(cadName(name).replace(/\s+/g, "_").toUpperCase()) || "SIMBOL"}`;
const tagName = (key: string) => say(key.trim().replace(/\s+/g, "_").toUpperCase()) || "ISIAN";
/** The circle through three points, counter-clockwise from `a0` to `a1`, degrees. Nothing when they lie in a line. */
export function arcThrough(p: [number, number], q: [number, number], s: [number, number]): { x: number; y: number; r: number; a0: number; a1: number } | null {
  const [ax, ay] = p, bx = q[0] - ax, by = q[1] - ay, cx = s[0] - ax, cy = s[1] - ay, d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) return null;
  const x = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, y = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
  const from = deg(Math.atan2(-y, -x)), to = deg(Math.atan2(cy - y, cx - x));
  return { x: ax + x, y: ay + y, r: Math.hypot(x, y), ...(d > 0 ? { a0: from, a1: to } : { a0: to, a1: from }) };
}
/** Text for MTEXT, where braces and backslashes mean something. */
const para = (lines: string[]) => lines.map((t) => say(t.replace(/[\\{}]/g, "\\$&")).replace(/\\\\U\+/g, "\\U+")).join("\\P");

/** `lineScale` is how much longer the dashes of a line are than on paper. */
export function toDxf(ents: Ent[], view: View, lineScale = view.scale, sheet: PaperName = "A3"): string {
  const { w: SHEET_W, h: SHEET_H } = PAPERS[sheet];
  // Fixed handles below 100 belong to the tables; everything else is numbered on from there.
  let last = 0xff;
  const id = () => (++last).toString(16).toUpperCase();
  const MODEL = "17", PAPER = "1B", pane = view.pane;
  const model: Space = { block: MODEL, paper: false, k: view.scale, at: (p) => [r(view.mx + (p.x - view.px) * view.scale), r(-(view.my + (p.y - view.py) * view.scale))] };
  const paper: Space = { block: PAPER, paper: true, k: 1, at: (p) => [r(p.x), r(SHEET_H - p.y)] };
  // The windows of a composed sheet may show the same part of the roof twice, so each has its own copy in the model,
  // side by side. The first stands at the true coordinates.
  let right = -Infinity;
  const windows = (view.panes ?? []).map((w) => {
    const left = w.mx + (w.x0 - w.px) * w.scale, off = right === -Infinity ? 0 : right + 5000 - left;
    right = Math.max(right, left + off + (w.x1 - w.x0) * w.scale);
    const space: Space = { block: MODEL, paper: false, k: w.scale, at: (p) => [r(w.mx + (p.x - w.px) * w.scale + off), r(-(w.my + (p.y - w.py) * w.scale))] };
    return { ...w, space };
  });
  const inside = (e: Ent) => !pane || (e.l !== "KOP" && e.l !== "BINGKAI" && pointsOf(e).every((p) => p.x > pane.x0 - 0.01 && p.x < pane.x1 + 0.01 && p.y > pane.y0 - 0.01 && p.y < pane.y1 + 0.01));

  const records: Code[] = [], blocks: Code[] = [], styles: Code[] = [], body: Code[] = [];
  let count = 0;
  const block = (name: string, draw: (s: string) => Code[], anonymous = false) => {
    const h = id(); count++;
    records.push(0, "BLOCK_RECORD", 5, h, 330, 9, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, name, 340, 0);
    blocks.push(0, "BLOCK", 5, id(), 330, h, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, name, 70, anonymous ? 1 : 0, 10, 0, 20, 0, 30, 0, 3, name, 1, "", ...draw(h), 0, "ENDBLK", 5, id(), 330, h, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd");
  };
  // A person's layer takes the look of its first object; another line type on it is said on the object itself.
  const layerType = new Map<string, Layer>();
  for (const e of ents) if (e.as && !layerType.has(layerName(e))) layerType.set(layerName(e), e.l);
  const head = (kind: string, e: Ent, s: Space): Code[] => {
    const base = e.as && layerType.get(layerName(e)), other = base && TYPES[base] !== TYPES[e.l];
    return [0, kind, 5, id(), 330, s.block, 100, "AcDbEntity", ...(s.paper ? [67, 1] : []), 8, s.inner ? "0" : say(layerName(e)), ...(s.inner ? [62, 0] : e.aci ? [62, e.aci] : []), ...(other ? [6, TYPES[e.l] ?? "Continuous"] : []), ...(e.k !== "image" && e.w && !e.wide ? [370, width(e.w)] : []), ...(TYPES[e.l] && s.paper && lineScale !== 1 ? [48, r(1 / lineScale)] : TYPES[e.l] && e.v !== undefined && !s.paper && s.k !== lineScale ? [48, r(s.k / lineScale)] : [])];
  };
  const poly = (e: Ent, pts: Pt[], close: boolean, s: Space, bulge?: number[]): Code[] => [...head("LWPOLYLINE", e, s), 100, "AcDbPolyline", 90, pts.length, 70, close ? 1 : 0, ...(e.wide ? [43, r(e.w! * s.k)] : []), ...pts.flatMap((p, i) => { const [x, y] = s.at(p); return [10, x, 20, y, ...(bulge?.[i] ? [42, Number(((s.flip ? -1 : 1) * bulge[i]).toFixed(8))] : [])]; })];
  /** A mask over its box, its outline counted from the middle of it, as CAD keeps a picture. */
  const wipeout = (e: Ent, ring: Pt[], s: Space): Code[] => {
    const pts = ring.map(s.at), x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), w = Math.max(...pts.map((p) => p[0])) - x0 || 1, h = Math.max(...pts.map((p) => p[1])) - y0 || 1;
    return [...head("WIPEOUT", e, s), 100, "AcDbWipeout", 90, 0, 10, r(x0), 20, r(y0), 30, 0, 11, r(w), 21, 0, 31, 0, 12, 0, 22, r(h), 32, 0, 13, 1, 23, 1, 340, 0, 70, 7, 280, 1, 281, 50, 282, 50, 283, 0, 360, 0, 71, 2, 91, pts.length + 1,
      ...[...pts, pts[0]].flatMap(([x, y]) => [14, Number(((x - x0) / w - 0.5).toFixed(8)), 24, Number((0.5 - (y - y0) / h).toFixed(8))])];
  };
  const filled = (e: Ent, rings: Pt[][], s: Space): Code[] => [...head("HATCH", e, s), 100, "AcDbHatch", 10, 0, 20, 0, 30, 0, 210, 0, 220, 0, 230, 1, 2, "SOLID", 70, 1, 71, 0, 91, rings.length, ...rings.flatMap((ring, i) => [92, i ? 2 : 3, 72, 0, 73, 1, 93, ring.length, ...ring.flatMap((p) => { const [x, y] = s.at(p); return [10, x, 20, y]; }), 97, 0]), 75, 0, 76, 1, 98, 0];
  /** A drawn arc, or the full circle when it closes on itself. */
  const curve = (e: Extract<Ent, { k: "line" }>, s: Space): Code[] => {
    const n = e.pts.length, a = s.at(e.pts[0]), z = s.at(e.pts[n - 1]), closed = Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-6 * s.k + 1e-3;
    const c = n > 2 ? arcThrough(a, s.at(e.pts[Math.floor(n / (closed ? 3 : 2))]), closed ? s.at(e.pts[Math.floor((2 * n) / 3)]) : z) : null;
    if (!c) return one(e, s);
    const round: Code[] = [100, "AcDbCircle", 10, r(c.x), 20, r(c.y), 30, 0, 40, r(c.r)];
    return closed ? [...head("CIRCLE", e, s), ...round] : [...head("ARC", e, s), ...round, 100, "AcDbArc", 50, Number(c.a0.toFixed(6)), 51, Number(c.a1.toFixed(6))];
  };
  const one = (e: Ent, s: Space): Code[] => {
    if (e.k === "image") {
      const at = (u: number, v: number): Pt => ({ x: e.x + u * e.w, y: e.y + v * e.h });
      if (e.rings?.length) return e.rings.flatMap((ring) => poly(e, Array.from({ length: ring.length / 2 }, (_, i) => at(ring[2 * i], ring[2 * i + 1])), true, s));
      // A photo has no outlines: its place is kept, with its name.
      return [...poly(e, [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], true, s), ...one({ k: "text", l: e.l, v: e.v, x: e.x + e.w / 2, y: e.y + e.h / 2, h: 2.5, t: `Gambar: ${e.name ?? "tanpa nama"}`, a: "m" }, s)];
    }
    // The logo keeps its outline only: its colours are not in the palette of a CAD file.
    if (e.k === "area" && e.wipe) return e.rings.flatMap((ring) => wipeout(e, ring, s));
    if (e.k === "area") return e.l === "LOGO" ? e.rings.flatMap((ring) => poly(e, ring, true, s)) : filled(e, e.rings, s);
    if (e.k === "circle") { const [x, y] = s.at(e); return [...head("CIRCLE", e, s), 100, "AcDbCircle", 10, x, 20, y, 30, 0, 40, r(e.r * s.k)]; }
    if (e.k === "text") {
      const [x, y] = s.at(e), j = e.a === "m" ? 1 : e.a === "e" ? 2 : 0;
      return [...head("TEXT", e, s), 100, "AcDbText", 10, x, 20, y, 30, 0, 40, r(e.h * s.k), 1, say(e.t), 50, r(-(e.rot ?? 0)), 41, 0.8, 7, STYLE, ...(j ? [72, j, 11, x, 21, y, 31, 0] : []), 100, "AcDbText"];
    }
    if (e.raw) return poly(e, e.raw.pts, !!e.close, s, e.raw.bulge);
    if (e.pts.length === 2 && !e.close && !e.wide) { const [a, b] = e.pts.map(s.at); return [...head("LINE", e, s), 100, "AcDbLine", 10, a[0], 20, a[1], 30, 0, 11, b[0], 21, b[1], 31, 0]; }
    const out = poly(e, e.pts, !!e.close, s);
    if (e.fill === "solid") out.push(...filled(e, [e.pts], s));
    return out;
  };

  // Dimension styles: one for every letter height and every ratio between what is measured and what is drawn.
  const known = new Map<string, string>();
  const styleOf = (h: number, k: number, factor: number, dp = 0, arrow = 1.2) => {
    const key = `${r(h)}|${r(k)}|${factor.toPrecision(6)}|${dp}|${arrow}`;
    if (!known.has(key)) {
      const name = `UKUR_${known.size + 1}`; known.set(key, name);
      styles.push(0, "DIMSTYLE", 105, id(), 330, 4, 100, "AcDbSymbolTableRecord", 100, "AcDbDimStyleTableRecord", 2, name, 70, 0, 3, "", 4, "", 40, r(k), 41, arrow, 42, 1, 43, 6, 44, 1.5, 45, 0, 46, 0, 47, 0, 48, 0, 140, r(h), 141, 0, 142, 1.2, 143, 0.03937007874, 144, Number(factor.toPrecision(6)), 145, 0, 146, 1, 147, 1, 148, 0,
        71, 0, 72, 0, 73, 0, 74, 0, 75, 0, 76, 0, 77, 1, 78, 8, 170, 0, 171, 0, 172, 1, 173, 0, 174, 0, 175, 0, 176, 256, 177, 256, 178, 256, 179, 0, 271, dp, 272, dp, 273, 2, 274, 2, 275, 0, 276, 0, 277, 2, 278, dp ? 44 : 46, 279, 0, 280, 0, 281, 0, 282, 0, 283, 1, 284, 8, 285, 0, 286, 0, 288, 0, 289, 3, 340, 30, 371, -2, 372, -2);
    }
    return known.get(key)!;
  };
  let dims = 0;
  const dimension = (d: Dim, text: Extract<Ent, { k: "text" }>, parts: Ent[], s: Space) => {
    const name = `*D${++dims}`, [a, b, at, mid] = [d.a, d.b, d.at, { x: text.x, y: text.y }].map(s.at), turn = -d.turn, c = Math.cos((turn * Math.PI) / 180), q = Math.sin((turn * Math.PI) / 180);
    const drawn = Math.abs((b[0] - a[0]) * c + (b[1] - a[1]) * q), factor = drawn ? d.mm / drawn : 1;
    // Where the drawing is shorter than the thing, as a slope seen from above, the true size is written out.
    const shown = [1, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 500].find((f) => Math.abs(f - factor) < f * 0.002 + 0.6 / Math.max(drawn, 1)), per = d.per ?? 1, format = (mm: number) => (mm * per).toFixed(d.dp ?? 0).replace(".", ","), exact = shown !== undefined && format(drawn * shown) === format(d.mm);
    block(name, (h) => [...parts, text].flatMap((e) => one(e, { ...s, block: h, paper: false })), true);
    body.push(...head("DIMENSION", text, s), 100, "AcDbDimension", 2, name, 3, styleOf(text.h, s.k, (shown ?? 1) * per, d.dp ?? 0), 10, at[0], 20, at[1], 30, 0, 11, mid[0], 21, mid[1], 31, 0, 70, d.moved ? 160 : 32, 71, 5, 1, exact ? "" : format(d.mm), 42, r(drawn * (shown ?? 1)), 100, "AcDbAlignedDimension", 13, a[0], 23, a[1], 33, 0, 14, b[0], 24, b[1], 34, 0, 50, r(turn), 100, "AcDbRotatedDimension");
  };

  // Modules of one size become one block, so they can be counted, and swapped by editing it once.
  const sides = (e: Ent): [number, number] | null => (e.k === "line" && e.l === "PV_MODUL" && e.close && e.pts.length === 4 ? [Math.hypot(e.pts[1].x - e.pts[0].x, e.pts[1].y - e.pts[0].y), Math.hypot(e.pts[2].x - e.pts[1].x, e.pts[2].y - e.pts[1].y)] : null);
  const sizes = new Map<string, { name: string; n: number; w: number; h: number }>();
  const sizeOf = (e: Ent, s: Space) => { const d = sides(e); return d && { key: `${s.paper}|${Math.round(d[0] * s.k)}|${Math.round(d[1] * s.k)}`, w: d[0] * s.k, h: d[1] * s.k }; };
  const where = ents.map((e) => (view.panes ? windows[e.v ?? -1]?.space ?? paper : inside(e) ? model : paper));
  ents.forEach((e, i) => { const z = sizeOf(e, where[i]); if (!z) return; const had = sizes.get(z.key); if (had) had.n++; else sizes.set(z.key, { name: "", n: 1, w: z.w, h: z.h }); });
  for (const [key, z] of sizes) {
    if (z.n < 2 || !(z.w > 0 && z.h > 0)) { sizes.delete(key); continue; }
    z.name = `MODUL_${key.startsWith("true") ? "DETAIL_" : ""}${Math.round(z.w)}X${Math.round(z.h)}`;
    block(z.name, (h) => [0, "LWPOLYLINE", 5, id(), 330, h, 100, "AcDbEntity", 8, "PV_MODUL", 100, "AcDbPolyline", 90, 4, 70, 1, 10, 0, 20, 0, 10, r(z.w), 20, 0, 10, r(z.w), 20, r(-z.h), 10, 0, 20, r(-z.h)]);
  }

  // Several lines of writing as one paragraph, its corner at the top of the first line.
  const paragraphOf = (texts: Array<Extract<Ent, { k: "text" }>>, s: Space, step: number, handle = id()): Code[] => {
    const e = texts[0], turn = ((e.rot ?? 0) * Math.PI) / 180, down = (t: (typeof texts)[number]) => -Math.sin(turn) * (t.x - e.x) + Math.cos(turn) * (t.y - e.y);
    const lines: string[] = [];
    for (const t of texts) { const n = Math.round(down(t) / (e.h * step)); while (lines.length < n) lines.push(""); lines.push(t.t); }
    const [x, y] = s.at({ x: e.x + Math.sin(turn) * e.h, y: e.y - Math.cos(turn) * e.h }), all = para(lines), parts = all.match(/[\s\S]{1,250}/g) ?? [""];
    const made = head("MTEXT", e, s);
    made[3] = handle;
    return [...made, 100, "AcDbMText", 10, x, 20, y, 30, 0, 40, r(e.h * s.k), 41, 0, 71, e.a === "m" ? 2 : e.a === "e" ? 3 : 1, 72, 5, ...parts.slice(0, -1).flatMap((p) => [3, p]), 1, parts[parts.length - 1], 7, STYLE,
      11, Number(Math.cos(turn).toFixed(8)), 21, Number((-Math.sin(turn)).toFixed(8)), 31, 0, 73, 1, 44, Number((step / (5 / 3)).toFixed(4))];
  };

  // Shapes that together are one thing.
  const things = new Map<string, number[]>();
  ents.forEach((e, i) => { if (e.cad) { const k = `${e.cad.t}|${e.cad.id}|${e.v ?? ""}`, l = things.get(k); if (l) l.push(i); else things.set(k, [i]); } });
  type Insert = Extract<CadTag, { t: "insert" }>;
  const fields = new Map<string, Map<string, Extract<Ent, { k: "text" }>>>();
  for (const e of ents) if (e.cad?.t === "insert" && e.cad.value && e.k === "text") { const m = fields.get(e.cad.block) ?? new Map(); if (!m.has(e.cad.value)) m.set(e.cad.value, e); fields.set(e.cad.block, m); }
  const symbols = new Map<string, string>(), names = new Set<string>();

  const thing = (list: Ent[], s: Space): Code[] | null => {
    const tag = list[0].cad!, texts = list.filter((e): e is Extract<Ent, { k: "text" }> => e.k === "text");
    if (tag.t === "mtext") return texts.length === list.length ? paragraphOf(texts, s, tag.step) : null;
    if (tag.t === "arc") {
      const e = list[0];
      return list.length === 1 && e.k === "line" ? curve(e, s) : null;
    }
    if (tag.t === "leader") {
      const path = list.find((e): e is Extract<Ent, { k: "line" }> => e.k === "line" && !e.close);
      if (!path || !texts.length) return null;
      const t = texts[0], note = id(), pts = path.pts.map(s.at), style = styleOf(t.h, s.k, 1, 0, 2.5);
      return [...head("LEADER", path, s), 100, "AcDbLeader", 3, style, 71, 1, 72, 0, 73, 0, 74, 1, 75, 0, 40, r(t.h * s.k), 41, r(Math.max(...texts.map((x) => x.t.length)) * t.h * 0.8 * s.k), 76, pts.length, ...pts.flatMap(([x, y]) => [10, x, 20, y, 30, 0]), 340, note,
        ...paragraphOf(texts, s, 1.65, note)];
    }
    // A symbol: find where its own millimetres landed, keep its shapes once as a block, and insert that.
    const sym = tag as Insert, pts = pointsIn(list.filter((e) => !(e.cad as Insert).value));
    const p0 = pts[sym.at[0]], p1 = pts[sym.at[1]];
    if (!p0 || !p1) return null;
    const m = sym.flip ? -1 : 1, a = { x: sym.local[0].x * m, y: -sym.local[0].y }, b = { x: sym.local[1].x * m, y: -sym.local[1].y }, q0 = s.at(p0), q1 = s.at(p1);
    const dx = b.x - a.x, dy = b.y - a.y, wx = q1[0] - q0[0], wy = q1[1] - q0[1], len = dx * dx + dy * dy;
    const re = (wx * dx + wy * dy) / len, im = (wy * dx - wx * dy) / len, scale = Math.hypot(re, im);
    if (!(scale > 0)) return null;
    const ox = q0[0] - (re * a.x - im * a.y), oy = q0[1] - (im * a.x + re * a.y);
    const toLocal = (p: Pt): [number, number] => { const [X, Y] = s.at(p), u = X - ox, v = Y - oy; return [r(((re * u + im * v) / (scale * scale)) * m), r((re * v - im * u) / (scale * scale))]; };
    let name = symbols.get(sym.block);
    const shapes = list.filter((e) => !(e.cad as Insert).value);
    if (!name) {
      name = blockName(sym.name);
      for (let n = 2; names.has(name); n++) name = `${blockName(sym.name)}_${n}`;
      names.add(name); symbols.set(sym.block, name);
      block(name, (h) => {
        const space: Space = { block: h, paper: false, inner: true, flip: sym.flip, k: s.k / scale, at: toLocal };
        return [...shapes.flatMap((e) => ((e.cad as Insert).arc !== undefined && e.k === "line" ? curve(e, space) : one(e, space))),
          ...[...(fields.get(sym.block) ?? [])].flatMap(([key, e]): Code[] => { const [x, y] = toLocal(e); return [...head("ATTDEF", e, space), 100, "AcDbText", 10, x, 20, y, 30, 0, 40, r(e.h * space.k), 1, "", 41, 0.8, 7, STYLE, 72, 1, 11, x, 21, y, 31, 0, 100, "AcDbAttributeDefinition", 3, say(key), 2, tagName(key), 70, 0]; })];
      });
    }
    const values = list.filter((e): e is Extract<Ent, { k: "text" }> => !!(e.cad as Insert).value && e.k === "text"), ins = head("INSERT", shapes[0], s), handle = ins[3];
    return [...ins, 100, "AcDbBlockReference", ...(values.length ? [66, 1] : []), 2, name, 10, r(ox), 20, r(oy), 30, 0, 41, r(scale * m), 42, r(scale), 43, r(scale), 50, r(deg(Math.atan2(im, re))),
      ...values.flatMap((e): Code[] => {
        const [x, y] = s.at(e), att = head("ATTRIB", e, s);
        att[5] = handle;
        return [...att, 100, "AcDbText", 10, x, 20, y, 30, 0, 40, r(e.h * s.k), 1, say(e.t), 41, 0.8, 7, STYLE, 72, 1, 11, x, 21, y, 31, 0, 100, "AcDbAttribute", 2, tagName((e.cad as Insert).value!), 70, 0];
      }),
      ...(values.length ? [0, "SEQEND", 5, id(), 330, handle, 100, "AcDbEntity", 8, say(layerName(shapes[0]))] : [])];
  };

  let held: Ent[] = [], home = model;
  const done = new Set<string>(), skip = new Set<number>();
  ents.forEach((e, i) => {
    if (skip.has(i)) return;
    let s = where[i];
    if (e.cad) {
      const k = `${e.cad.t}|${e.cad.id}|${e.v ?? ""}`;
      if (!done.has(k)) {
        done.add(k);
        const all = things.get(k)!, made = thing(all.map((n) => ents[n]), s);
        if (made) { for (const n of all) skip.add(n); body.push(...made); return; }
      }
    }
    // The lines of a dimension come just before its number and stay with it, also when one of them reaches over the edge of the view.
    if (e.k === "line" && e.part) { if (!held.length) home = s; else if (s === model) home = model; held.push(e); return; }
    if (e.k === "text" && e.dim) { if (held.length) s = home; dimension(e.dim, e, held, s); held = []; return; }
    const z = sizeOf(e, s), size = z && sizes.get(z.key);
    if (size && e.k === "line") { const [a, b] = e.pts.map(s.at); body.push(...head("INSERT", e, s), 100, "AcDbBlockReference", 2, size.name, 10, a[0], 20, a[1], 30, 0, 50, r((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI)); return; }
    body.push(...one(e, s));
  });

  // What the model covers, for the first look at it and for the viewport.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  ents.forEach((e, i) => { if (!where[i].paper) for (const p of pointsOf(e)) { const [x, y] = where[i].at(p); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } });
  if (!(x1 >= x0)) [x0, y0, x1, y1] = [0, 0, SHEET_W, SHEET_H];
  const middle = [r((x0 + x1) / 2), r((y0 + y1) / 2)], tall = r(Math.max(y1 - y0, (x1 - x0) / 1.4, 1) * 1.05);
  const viewport = (n: number, h: string, cx: number, cy: number, w: number, tallPaper: number, vx: number, vy: number, vh: number): Code[] => [0, "VIEWPORT", 5, h, 330, PAPER, 100, "AcDbEntity", 67, 1, 8, "VIEWPORT", 100, "AcDbViewport", 10, r(cx), 20, r(cy), 30, 0, 40, r(w), 41, r(tallPaper), 68, n, 69, n, 12, r(vx), 22, r(vy), 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 42, 50, 43, 0, 44, 0, 45, r(vh), 50, 0, 51, 0, 72, 100, 90, n === 1 ? 557088 : 16384, 1, "", 281, 0, 71, 0, 74, 0, 110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0, 79, 0, 146, 0];
  if (pane) {
    const c = { x: (pane.x0 + pane.x1) / 2, y: (pane.y0 + pane.y1) / 2 }, [vx, vy] = model.at(c), [px, py] = paper.at(c), h = pane.y1 - pane.y0;
    body.push(...viewport(2, id(), px, py, pane.x1 - pane.x0, h, vx, vy, h * view.scale));
  }
  windows.forEach((w, i) => {
    const c = { x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2 }, [vx, vy] = w.space.at(c), [px, py] = paper.at(c), h = w.y1 - w.y0;
    body.push(...viewport(2 + i, id(), px, py, w.x1 - w.x0, h, vx, vy, h * w.scale));
  });

  const kinds = new Set(ents.map((e) => e.l)), typed = (Object.keys(LAYERS) as Layer[]).filter((l) => kinds.has(l) && TYPES[l]);
  const used = new Map<string, { l: Layer; aci: number }>(ents.map((e) => [say(layerName(e)), { l: e.l, aci: e.as?.aci ?? LAYERS[e.l].aci }]));
  const row = (kind: string, table: string, sub: string, name: string, more: Code[]): Code[] => [0, kind, 5, id(), 330, table, 100, "AcDbSymbolTableRecord", 100, `AcDb${sub}TableRecord`, 2, name, 70, 0, ...more];
  const table = (name: string, h: string, n: number, rows: Code[], more: Code[] = []): Code[] => [0, "TABLE", 2, name, 5, h, 330, 0, 100, "AcDbSymbolTable", 70, n, ...more, ...rows, 0, "ENDTAB"];
  const layer = (name: string, aci: number, type: string, pen: number, more: Code[] = []) => row("LAYER", "1", "Layer", name, [62, aci, 6, type, ...more, 370, pen, 390, 13]);
  const space = (name: string, begin: string, end: string, rec: string): Code[] => [0, "BLOCK", 5, begin, 330, rec, 100, "AcDbEntity", ...(rec === PAPER ? [67, 1] : []), 8, "0", 100, "AcDbBlockBegin", 2, name, 70, 0, 10, 0, 20, 0, 30, 0, 3, name, 1, "", 0, "ENDBLK", 5, end, 330, rec, 100, "AcDbEntity", ...(rec === PAPER ? [67, 1] : []), 8, "0", 100, "AcDbBlockEnd"];
  const dictionary = (h: string, owner: string | number, list: Array<[string, string]>): Code[] => [0, "DICTIONARY", 5, h, 330, owner, 100, "AcDbDictionary", 281, 1, ...list.flatMap(([n, v]) => [3, n, 350, v])];
  const layout = (h: string, name: string, order: number, rec: string, flags: number, more: Code[]): Code[] => [0, "LAYOUT", 5, h, 330, "D", 100, "AcDbPlotSettings", 1, "", 2, "DWG To PDF.pc3", 4, `ISO_full_bleed_${sheet}_(${SHEET_W.toFixed(2)}_x_${SHEET_H.toFixed(2)}_MM)`, 6, "", 40, 0, 41, 0, 42, 0, 43, 0, 44, SHEET_W, 45, SHEET_H, 46, 0, 47, 0, 48, 0, 49, 0, 140, 0, 141, 0, 142, 1, 143, 1, 70, flags, 72, 1, 73, 0, 74, 5, 7, "monochrome.ctb", 75, 16, 147, 1, 148, 0, 149, 0, 100, "AcDbLayout", 1, name, 70, 1, 71, order, 10, 0, 20, 0, 11, SHEET_W, 21, SHEET_H, 12, 0, 22, 0, 32, 0, 14, order ? 0 : r(x0), 24, order ? 0 : r(y0), 34, 0, 15, order ? SHEET_W : r(x1), 25, order ? SHEET_H : r(y1), 35, 0, 146, 0, 13, 0, 23, 0, 33, 0, 16, 1, 26, 0, 36, 0, 17, 0, 27, 1, 37, 0, 76, 1, 330, rec, ...more];

  const tables: Code[] = [
    ...table("VPORT", "8", 1, [0, "VPORT", 5, "23", 330, 8, 100, "AcDbSymbolTableRecord", 100, "AcDbViewportTableRecord", 2, "*Active", 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, middle[0], 22, middle[1], 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, tall, 41, 1.4, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 1000, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0, 281, 0, 65, 0, 146, 0]),
    ...table("LTYPE", "2", 3 + typed.length, [["ByBlock", "24"], ["ByLayer", "25"], ["Continuous", "26"]].flatMap(([n, h]): Code[] => [0, "LTYPE", 5, h, 330, 2, 100, "AcDbSymbolTableRecord", 100, "AcDbLinetypeTableRecord", 2, n, 70, 0, 3, "", 72, 65, 73, 0, 40, 0])
      .concat(typed.flatMap((l) => { const d = (LAYERS[l] as { dash: readonly number[] }).dash; return row("LTYPE", "2", "Linetype", TYPES[l], [3, TYPES[l], 72, 65, 73, d.length, 40, r(d.reduce((a, b) => a + b, 0)), ...d.flatMap((v, i) => [49, i % 2 ? -v : v, 74, 0])]); }))),
    ...table("LAYER", "1", 3 + used.size, [0, "LAYER", 5, "27", 330, 1, 100, "AcDbSymbolTableRecord", 100, "AcDbLayerTableRecord", 2, "0", 70, 0, 62, 7, 6, "Continuous", 370, -3, 390, 13, ...layer("Defpoints", 7, "Continuous", -3, [290, 0]), ...layer("VIEWPORT", 8, "Continuous", -3, [290, 0]), ...[...used].flatMap(([name, { l, aci }]) => layer(name, aci, TYPES[l] ?? "Continuous", width(LAYERS[l].pen)))]),
    ...table("STYLE", "5", 2, [["Standard", "29", 1, "txt"], [STYLE, "30", 0.8, "isocp.shx"]].flatMap(([n, h, w, f]): Code[] => [0, "STYLE", 5, h, 330, 5, 100, "AcDbSymbolTableRecord", 100, "AcDbTextStyleTableRecord", 2, n, 70, 0, 40, 0, 41, w, 50, 0, 71, 0, 42, 2.5, 3, f, 4, ""])),
    ...table("VIEW", "7", 0, []), ...table("UCS", "6", 0, []),
    ...table("APPID", "3", 1, [0, "APPID", 5, "2A", 330, 3, 100, "AcDbSymbolTableRecord", 100, "AcDbRegAppTableRecord", 2, "ACAD", 70, 0]),
    ...table("DIMSTYLE", "4", known.size + 1, [0, "DIMSTYLE", 105, "2B", 330, 4, 100, "AcDbSymbolTableRecord", 100, "AcDbDimStyleTableRecord", 2, "Standard", 70, 0, 40, 1, 41, 2.5, 140, 2.5, 340, 29, ...styles], [100, "AcDbDimStyleTable"]),
    ...table("BLOCK_RECORD", "9", 2 + count, [0, "BLOCK_RECORD", 5, MODEL, 330, 9, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Model_Space", 340, "1A", 0, "BLOCK_RECORD", 5, PAPER, 330, 9, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Paper_Space", 340, "1E", ...records]),
  ];
  const seed = (last + 1).toString(16).toUpperCase(), sheeted = !!pane || windows.length > 0, name = sheeted ? "Lembar" : "Layout1";
  return [
    0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1015", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$EXTMIN", 10, r(x0), 20, r(y0), 30, 0, 9, "$EXTMAX", 10, r(x1), 20, r(y1), 30, 0, 9, "$LIMMIN", 10, r(x0), 20, r(y0), 9, "$LIMMAX", 10, r(x1), 20, r(y1), 9, "$LTSCALE", 40, lineScale, 9, "$TEXTSTYLE", 7, STYLE, 9, "$CLAYER", 8, "0", 9, "$HANDSEED", 5, seed,
    9, "$TILEMODE", 70, sheeted ? 0 : 1, 9, "$MEASUREMENT", 70, 1, 9, "$INSUNITS", 70, 4, 9, "$PSLTSCALE", 70, 0, 9, "$LWDISPLAY", 290, 1, 0, "ENDSEC",
    0, "SECTION", 2, "CLASSES", ...[["ACDBDICTIONARYWDFLT", "AcDbDictionaryWithDefault"], ["ACDBPLACEHOLDER", "AcDbPlaceHolder"], ["LAYOUT", "AcDbLayout"]].flatMap(([a, b]): Code[] => [0, "CLASS", 1, a, 2, b, 3, "ObjectDBX Classes", 90, 0, 280, 0, 281, 0]), ...(ents.some((e) => e.k === "area" && e.wipe) ? [0, "CLASS", 1, "WIPEOUT", 2, "AcDbWipeout", 3, "WipeOut", 90, 127, 280, 0, 281, 1] : []), 0, "ENDSEC",
    0, "SECTION", 2, "TABLES", ...tables, 0, "ENDSEC",
    0, "SECTION", 2, "BLOCKS", ...space("*Model_Space", "18", "19", MODEL), ...space("*Paper_Space", "1C", "1D", PAPER), ...blocks, 0, "ENDSEC",
    0, "SECTION", 2, "ENTITIES", ...viewport(1, "2F", SHEET_W / 2, SHEET_H / 2, SHEET_W * 1.1, SHEET_H * 1.1, SHEET_W / 2, SHEET_H / 2, SHEET_H * 1.1), ...body, 0, "ENDSEC",
    0, "SECTION", 2, "OBJECTS", ...dictionary("A", 0, [["ACAD_GROUP", "C"], ["ACAD_LAYOUT", "D"], ["ACAD_MLINESTYLE", "10"], ["ACAD_PLOTSETTINGS", "11"], ["ACAD_PLOTSTYLENAME", "12"]]),
    ...dictionary("C", "A", []), ...dictionary("D", "A", [["Model", "1A"], [name, "1E"]]), ...dictionary("10", "A", [["Standard", "22"]]), ...dictionary("11", "A", []),
    0, "ACDBDICTIONARYWDFLT", 5, "12", 330, "A", 100, "AcDbDictionary", 281, 1, 3, "Normal", 350, 13, 100, "AcDbDictionaryWithDefault", 340, 13, 0, "ACDBPLACEHOLDER", 5, "13", 330, 12,
    0, "MLINESTYLE", 5, "22", 102, "{ACAD_REACTORS", 330, 10, 102, "}", 330, 10, 100, "AcDbMlineStyle", 2, "Standard", 70, 0, 3, "", 62, 256, 51, 90, 52, 90, 71, 2, 49, 0.5, 62, 256, 6, "BYLAYER", 49, -0.5, 62, 256, 6, "BYLAYER",
    ...layout("1A", "Model", 0, MODEL, 1024, []), ...layout("1E", name, 1, PAPER, 672, [331, "2F"]), 0, "ENDSEC", 0, "EOF",
  ].join("\r\n") + "\r\n";
}
