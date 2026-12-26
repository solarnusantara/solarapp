// Sheets the drafter composes: windows on the roof, and writing, lines, dimensions, tables, pictures and notes
// on the paper. Sizes and positions are millimetres of paper; a window looks at `cx, cy` on the roof.
import type { SavedLayout } from "../../engine/layoutStore";
import type { Plan } from "../drawings";
import { emitCad } from "./emitCad";
import { validObj, type Obj, type World } from "../draw/model";
import { num } from "../format";
import { saidScale, table } from "./frame";
import { PAPER_VIEW, Pen, wrapText, type Ent, type Pane, type Pt } from "./pen";
import { drawPlan } from "./plan";
import { PAPERS } from "./paper";
import type { StringPlan } from "./strings";
import { isPicture } from "./kop";
import { groupOf, TITLE_MAX, type Group } from "./manage";

export const CONTENTS = { layout: "Tata letak", string: "Rencana string", mounting: "Rencana rel", cable: "Jalur kabel", draw: "Gambar bebas" } as const;
export type Content = keyof typeof CONTENTS;
export const PHOTO_MAX = 300_000;

export interface OwnSheet { id: string; seq: number; title: string; group: Group }
/** `pw` is the width of the paper an item was placed on; left out means A3. */
type Base = { id: string; sheet: string; z: number; pw?: number };
export const STAMPS = ["SUDAH DIPERIKSA", "UNTUK PERSETUJUAN", "UNTUK KONSTRUKSI", "BELUM UNTUK KONSTRUKSI", "AS-BUILT"] as const;
/** An arrow from `a`, where its words stand, to what it points at. */
export type ArrowItem = Base & { t: "arrow"; a: Pt; b: Pt; /** Bends between them, from the words to the point. */ via?: Pt[]; text: string };
export type StampItem = Base & { t: "stamp"; x: number; y: number; text: string };
export type ViewItem = Base & { t: "view"; x: number; y: number; w: number; h: number; show: Content; scale: number; cx: number; cy: number };
export type NoteItem = Base & { t: "note"; x: number; y: number; w: number; title: string; text: string };
export type TableItem = Base & { t: "table"; x: number; y: number; w: number; title: string; rows: string[][] };
export type ImageItem = Base & { t: "image"; x: number; y: number; w: number; h: number; data: string; name: string };
/** Writing, lines and dimensions are the objects of the free drawing, placed on the paper. */
export type PaperObj = Base & Extract<Obj, { t: "line" | "text" | "dim" }>;
export type Item = ViewItem | NoteItem | TableItem | ImageItem | PaperObj | ArrowItem | StampItem;

export const stampSize = (text: string) => ({ w: text.length * 3.2 + 8, h: 9 });
/** Every paper has the same shape, so what was placed on one stays at the same spot of another. */
export function onPaper(i: Item, width: number): Item {
  const k = width / (i.pw ?? PAPERS.A3.w);
  if (k === 1) return i;
  const P = <T extends Pt>(p: T): T => ({ ...p, x: p.x * k, y: p.y * k }), pw = width;
  if (i.t === "line") return { ...i, pw, pts: i.pts.map(P) };
  if (i.t === "dim") return { ...i, pw, a: P(i.a), b: P(i.b), at: P(i.at) };
  if (i.t === "arrow") return { ...i, pw, a: P(i.a), b: P(i.b), ...(i.via && { via: i.via.map(P) }) };
  if (i.t === "text") return { ...i, pw, at: P(i.at) };
  if (i.t === "stamp") return { ...P(i), pw };
  if (i.t === "note" || i.t === "table") return { ...P(i), pw, w: i.w * k };
  return { ...P(i), pw, w: i.w * k, h: i.h * k };
}

const finite = (...v: unknown[]) => v.every((n) => typeof n === "number" && Number.isFinite(n));
export function validItem(v: any): v is Item {
  if (!v || typeof v.id !== "string" || typeof v.sheet !== "string" || !finite(v.z)) return false;
  switch (v.t) {
    case "view": return finite(v.x, v.y, v.w, v.h, v.scale, v.cx, v.cy) && v.w > 0 && v.h > 0 && v.scale > 0 && Object.prototype.hasOwnProperty.call(CONTENTS, v.show);
    case "note": return finite(v.x, v.y, v.w) && v.w > 0 && typeof v.text === "string" && typeof v.title === "string";
    case "table": return finite(v.x, v.y, v.w) && v.w > 0 && typeof v.title === "string" && Array.isArray(v.rows) && v.rows.length > 0 && v.rows.every((r: unknown) => Array.isArray(r) && r.length > 0 && r.every((c) => typeof c === "string"));
    case "image": return finite(v.x, v.y, v.w, v.h) && v.w > 0 && v.h > 0 && isPicture(v.data, PHOTO_MAX) && typeof v.name === "string";
    case "arrow": return !!v.a && !!v.b && finite(v.a.x, v.a.y, v.b.x, v.b.y) && typeof v.text === "string" && (v.via === undefined || (Array.isArray(v.via) && v.via.every((p: any) => finite(p?.x, p?.y))));
    case "stamp": return finite(v.x, v.y) && typeof v.text === "string" && v.text.length > 0;
    case "line": case "text": case "dim": return validObj({ layer: "0", ...v });
    default: return false;
  }
}

const values = (v: unknown): any[] => (v && typeof v === "object" && !Array.isArray(v) ? Object.values(v as object) : []);
export const ownSheetsOf = (layout: SavedLayout | null | undefined): OwnSheet[] => values((layout as any)?.ownSheets)
  .filter((s) => s && typeof s.id === "string" && finite(s.seq) && typeof s.title === "string")
  .map((s) => ({ id: s.id, seq: s.seq, title: s.title.trim().slice(0, TITLE_MAX) || "Lembar sendiri", group: ["GN", "PV", "EL", "TS", "ST", "DOC"].includes(s.group) ? s.group : "LT" }))
  .sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
export const itemsOf = (layout: SavedLayout | null | undefined, sheet: string, width: number = PAPERS.A3.w): Item[] => values((layout as any)?.ownItems).filter((v) => validItem(v) && v.sheet === sheet).map((v) => onPaper(v, width)).sort((a, b) => a.z - b.z || a.id.localeCompare(b.id));
export const ownNo = (s: Pick<OwnSheet, "seq">) => `LT-${String(s.seq).padStart(3, "0")}`;
export const ownGroup = (s: OwnSheet): Group => (s.group === "LT" ? groupOf("LT") : s.group);

// ------------------------------------------------------------------ cutting to the window
export interface Rect { x0: number; y0: number; x1: number; y1: number }
const inside = (p: Pt, r: Rect) => p.x >= r.x0 - 1e-6 && p.x <= r.x1 + 1e-6 && p.y >= r.y0 - 1e-6 && p.y <= r.y1 + 1e-6;
function segment(a: Pt, b: Pt, r: Rect): [Pt, Pt] | null {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  const at = (t: number): Pt => ({ x: a.x + dx * t, y: a.y + dy * t });
  return [t0 === 0 ? a : at(t0), t1 === 1 ? b : at(t1)];
}
function polygon(pts: Pt[], r: Rect): Pt[] {
  let out = pts;
  for (const [axis, limit, sign] of [["x", r.x0, 1], ["x", r.x1, -1], ["y", r.y0, 1], ["y", r.y1, -1]] as const) {
    const from = out; out = [];
    from.forEach((b, i) => {
      const a = from[(i + from.length - 1) % from.length], ina = (a[axis] - limit) * sign >= 0, inb = (b[axis] - limit) * sign >= 0;
      if (ina !== inb) { const t = (limit - a[axis]) / (b[axis] - a[axis]); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
      if (inb) out.push(b);
    });
  }
  return out;
}
/** What of a drawing lies inside the window. Cut here, so screen, PDF and CAD file show the same. */
export function clip(ents: Ent[], r: Rect): Ent[] {
  const out: Ent[] = [];
  let group: Ent[] = [];
  const whole = (e: Ent): boolean => {
    if (e.k === "text") return inside(e, r);
    if (e.k === "circle") return inside({ x: e.x - e.r, y: e.y - e.r }, r) && inside({ x: e.x + e.r, y: e.y + e.r }, r);
    if (e.k === "image") return inside(e, r) && inside({ x: e.x + e.w, y: e.y + e.h }, r);
    return (e.k === "line" ? e.pts : e.rings.flat()).every((p) => inside(p, r));
  };
  const cut = (e: Ent) => {
    if (whole(e)) { out.push(e); return; }
    if (e.k === "area") { const rings = e.rings.map((x) => polygon(x, r)).filter((x) => x.length > 2); if (rings.length) out.push({ ...e, rings }); return; }
    if (e.k === "circle") {
      const pts = Array.from({ length: 49 }, (_, i) => ({ x: e.x + e.r * Math.cos((i / 24) * Math.PI), y: e.y + e.r * Math.sin((i / 24) * Math.PI) }));
      cut({ k: "line", l: e.l, pts, ...(e.as && { as: e.as }) });
      return;
    }
    if (e.k !== "line") return;
    if (e.close && e.fill) { const pts = polygon(e.pts, r); if (pts.length > 2) out.push({ ...e, pts }); return; }
    const pts = e.close ? [...e.pts, e.pts[0]] : e.pts;
    let run: Pt[] = [];
    const flush = () => { if (run.length > 1) out.push({ ...e, close: false, pts: run }); run = []; };
    for (let i = 1; i < pts.length; i++) {
      const s = segment(pts[i - 1], pts[i], r);
      if (!s) { flush(); continue; }
      if (!run.length || run[run.length - 1] !== s[0]) { flush(); run = [s[0]]; }
      run.push(s[1]);
      if (s[1] !== pts[i]) flush();
    }
    flush();
  };
  for (const e of ents) {
    // A dimension stays whole or goes: half a dimension measures nothing.
    if (e.k === "line" && e.part) { group.push(e); continue; }
    if (e.k === "text" && e.dim) { group.push(e); if (group.every(whole)) out.push(...group); group = []; continue; }
    cut(e);
  }
  out.push(...group.filter(whole));
  const cutIds = new Set(ents.flatMap((e) => (e.cad && !whole(e) ? [e.cad.id] : [])));
  return cutIds.size ? out.map((e) => (e.cad && cutIds.has(e.cad.id) ? { ...e, cad: undefined } : e)) : out;
}

// ------------------------------------------------------------------ drawing
export const viewRect = (v: ViewItem): Rect => ({ x0: v.x, y0: v.y, x1: v.x + v.w, y1: v.y + v.h });
export const viewPane = (v: ViewItem): Pane => ({ ...viewRect(v), scale: v.scale, px: v.x + v.w / 2, py: v.y + v.h / 2, mx: v.cx, my: v.cy });
export interface OwnContext { plan: Plan; strings: StringPlan | null; north: number; world: World | undefined; /** The window of a sheet the program drew, for dimensions written on it. */ under?: Rect & { scale: number } }

function windowEnts(v: ViewItem, c: OwnContext): Ent[] {
  const p = new Pen(viewPane(v));
  if (v.show === "draw") { if (c.plan.draw) emitCad(p, c.plan.draw); }
  else drawPlan(p, c.plan, v.show, { north: c.north, strings: c.strings });
  return clip(p.ents, viewRect(v));
}

/** The window a paper dimension measures in, so it can tell the size on the roof. */
export const scaleAt = (views: ViewItem[], a: Pt, b: Pt, under?: OwnContext["under"]): number => [...views].reverse().find((v) => inside(a, viewRect(v)) && inside(b, viewRect(v)))?.scale ?? (under && inside(a, under) && inside(b, under) ? under.scale : 1);

const ROW = 3.4;
export function noteLines(n: NoteItem): string[] { return n.text.split("\n").flatMap((t) => (t.trim() ? wrapText(t, n.w - 4, 2) : [""])); }
/** How high a note or table stands, for picking it up on screen. */
export const heightOf = (i: NoteItem | TableItem) => (i.t === "note" ? (i.title ? 6 : 1) + noteLines(i).length * ROW + 2 : 4.6 + i.rows.length * 4.5);

export function drawOwn(items: Item[], c: OwnContext): { ents: Ent[]; panes: Pane[]; scales: number[] } {
  const views = items.filter((i): i is ViewItem => i.t === "view"), ents: Ent[] = [];
  views.forEach((v, i) => { for (const e of windowEnts(v, c)) ents.push({ ...e, v: i }); });
  const p = new Pen();
  for (const v of views) {
    p.box("KOP_TIPIS", v.x, v.y, v.w, v.h);
    p.text(v.x + 1, v.y + v.h + 3.4, `${CONTENTS[v.show]}, skala 1:${saidScale(v.scale)}`, { h: 2.2, b: true, w: Math.max(40, v.w - 2) });
  }
  for (const it of items) {
    if (it.t === "view") continue;
    if (it.t === "note") {
      p.box("KOP", it.x, it.y, it.w, heightOf(it), "#fff");
      if (it.title) p.text(it.x + 2, it.y + 4, it.title.toUpperCase(), { h: 2.2, b: true, w: it.w - 4 });
      const from = p.ents.length;
      noteLines(it).forEach((t, k) => p.text(it.x + 2, it.y + (it.title ? 6 : 1) + (k + 1) * ROW - 0.6, t, { h: 2 }));
      if (p.ents.length - from > 1) for (const e of p.ents.slice(from)) e.cad = { t: "mtext", id: it.id, step: ROW / 2 };
    } else if (it.t === "table") {
      const n = Math.max(...it.rows.map((r) => r.length)), pad = (r: string[]) => Array.from({ length: n }, (_, i) => r[i] ?? "");
      table(p, it.x, it.y, it.w, { title: it.title, head: pad(it.rows[0]), rows: it.rows.slice(1).map(pad), widths: Array(n).fill(1 / n) }, 4.5);
    } else if (it.t === "arrow") {
      const from = p.ents.length;
      const { a, b, via = [] } = it, from_ = via.at(-1) ?? a, first = via[0] ?? b, l = Math.hypot(b.x - from_.x, b.y - from_.y) || 1, u = (b.x - from_.x) / l, v = (b.y - from_.y) / l, back = (s: number): Pt => ({ x: b.x - u * 3 + -v * s, y: b.y - v * 3 + u * s });
      p.ents.push({ k: "line", l: "GAMBAR", pts: [a, ...via, b] }, { k: "line", l: "GAMBAR", pts: [b, back(1), back(-1)], close: true, fill: "solid" });
      // The words stand on the far side of the tail from the point.
      it.text.split("\n").forEach((t, k, all) => p.text(a.x + (first.x >= a.x ? -1 : 1), a.y + 1 + (k - (all.length - 1) / 2) * 4, t, { h: 2.5, a: first.x >= a.x ? "e" : undefined, clear: true }));
      for (const e of p.ents.slice(from)) e.cad = { t: "leader", id: it.id };
    } else if (it.t === "stamp") {
      const { w, h } = stampSize(it.text);
      p.box("CAP", it.x, it.y, w, h, "#fff");
      p.text(it.x + w / 2, it.y + h / 2 + 1.8, it.text, { h: 3.6, b: true, a: "m", l: "CAP" });
    } else if (it.t === "image") p.ents.push({ k: "image", l: "LOGO", x: it.x, y: it.y, w: it.w, h: it.h, data: it.data, name: it.name });
    else {
      const from = p.ents.length, w: World = { drawObjects: {}, drawLayers: {}, drawBlocks: {}, drawStyles: {}, segments: [], obstacles: [], walkways: [], modules: [], north: 0 };
      emitCad(p, w, [{ ...it, layer: "0" } as Obj]);
      if (it.t !== "dim") continue;
      const k = scaleAt(views, it.a, it.b, c.under);
      if (k !== 1) for (let i = from; i < p.ents.length; i++) { const e = p.ents[i]; if (e.k === "text" && e.dim) p.ents[i] = { ...e, t: String(Math.round(e.dim.mm * k)), dim: { ...e.dim, mm: e.dim.mm * k } }; }
    }
  }
  return { ents: [...ents, ...p.ents], panes: views.map(viewPane), scales: [...new Set(views.map((v) => v.scale))] };
}
export const ownView = (panes: Pane[]) => (panes.length ? { ...PAPER_VIEW, panes } : PAPER_VIEW);
