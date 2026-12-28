// One drawing, two outputs: every sheet is a list of simple shapes in millimetres of paper, and the screen,
// the PDF and the DXF are all made from that list, so they cannot differ.
import type { TurnedBox } from "../../pv/turned";
import { corners } from "../../pv/turned";

export interface Pt { x: number; y: number }

/** Widths follow ISO 128-20 (wide : narrow = 2 : 1, frame 0,7 mm as ISO 5457 asks). `dash` is in mm of paper. */
export const LAYERS = {
  BINGKAI: { pen: 0.7, aci: 7 }, KOP: { pen: 0.35, aci: 7 }, KOP_TIPIS: { pen: 0.18, aci: 8 }, TEKS: { pen: 0.25, aci: 7 },
  UKURAN: { pen: 0.18, aci: 2 }, BATAS_AREA: { pen: 0.35, aci: 6, dash: [8, 1.5, 1.5, 1.5, 1.5, 1.5] }, SEGMEN: { pen: 0.5, aci: 7 }, PENGHALANG: { pen: 0.35, aci: 1 }, JALUR_JALAN: { pen: 0.18, aci: 1, dash: [2.5, 1.2] },
  PV_MODUL: { pen: 0.18, aci: 5 }, MODUL_MATI: { pen: 0.13, aci: 8 }, PAGAR: { pen: 0.35, aci: 3 }, PV_BLOK: { pen: 0.35, aci: 7 }, STRING: { pen: 0.35, aci: 4 }, SISA_MODUL: { pen: 0.35, aci: 1 },
  REL: { pen: 0.35, aci: 4 }, TIANG: { pen: 0.35, aci: 30 }, DUDUKAN: { pen: 0.25, aci: 30 },
  INVERTER: { pen: 0.5, aci: 7 }, KABEL_AC: { pen: 0.5, aci: 1 }, KABEL_DC: { pen: 0.35, aci: 4 }, PE: { pen: 0.35, aci: 3, dash: [5, 1.2, 1, 1.2] }, BONDING: { pen: 0.35, aci: 3 },
  TALI_PENGAMAN: { pen: 0.35, aci: 30, dash: [4, 1] }, DINDING_API: { pen: 0.7, aci: 1, dash: [6, 1.5] }, TALANG: { pen: 0.35, aci: 4, dash: [8, 1.5] }, PIPA_AIR: { pen: 0.35, aci: 5 }, TRAY_KABEL: { pen: 0.5, aci: 6, dash: [3, 1, 1, 1] },
  LOGO: { pen: 0, aci: 5 }, BUSBAR: { pen: 1, aci: 7 }, SIMBOL: { pen: 0.35, aci: 7 }, BELUM_ADA: { pen: 0.25, aci: 8, dash: [2, 1.2] }, BATAS_PANEL: { pen: 0.25, aci: 8, dash: [6, 1.5, 1, 1.5] },
  // Revisions: `ink` is the colour on screen and paper; blue and orange stay apart for colour-blind readers.
  REVISI: { pen: 0.5, aci: 1 }, REV_LAMA: { pen: 0.6, aci: 30, dash: [1.6, 0.9], ink: "#d55e00" }, REV_BARU: { pen: 0.6, aci: 5, ink: "#0072b2" },
  CAP: { pen: 0.7, aci: 1, ink: "#b00020" }, KOMENTAR: { pen: 0.6, aci: 1, ink: "#be123c" },
  TANAH: { pen: 0.7, aci: 30 }, RANGKA: { pen: 0.35, aci: 7 }, FONDASI: { pen: 0.35, aci: 8, dash: [2.5, 1.2] },
  // Free drawing, one per line type; a person's own layer name travels in `as`.
  GAMBAR: { pen: 0.25, aci: 7 }, GAMBAR_PUTUS: { pen: 0.25, aci: 7, dash: [3, 1.5] }, GAMBAR_SUMBU: { pen: 0.25, aci: 7, dash: [8, 1.5, 1.5, 1.5] }, GAMBAR_TITIK: { pen: 0.25, aci: 7, dash: [0.5, 1.2] },
} as const satisfies Record<string, { pen: number; aci: number; dash?: readonly number[]; ink?: string }>;
export type Layer = keyof typeof LAYERS;
/** Black, so it survives a photocopy, unless the layer says otherwise. */
export const inkOf = (name: Layer): string => { const l = LAYERS[name]; return "ink" in l ? l.ink : "#111111"; };

/** The same layers in colour: the CAD colour of each, dark enough for white paper. */
const ON_PAPER: Record<number, string> = { 1: "#c00000", 2: "#8a5a00", 3: "#1b7f2a", 4: "#00707c", 5: "#1f4fbf", 6: "#8e24aa", 7: "#111111", 8: "#6b6b6b", 30: "#b45309" };
export const paintOf = (name: Layer, colour?: boolean, aci?: number): string => (colour && !("ink" in LAYERS[name]) ? ON_PAPER[aci ?? LAYERS[name].aci] ?? ON_PAPER[7] : inkOf(name));

/** What several shapes are together, for the CAD file. `id` joins the shapes of one thing. */
export type CadTag =
  | { t: "arc" | "leader"; id: string }
  /** A paragraph; `step` is the distance from line to line in letter heights. */
  | { t: "mtext"; id: string; step: number }
  /** A symbol. `local` are two of its points in its own millimetres, `at` where they stand among the points of its shapes. */
  | { t: "insert"; id: string; block: string; name: string; flip?: boolean; at: [number, number]; local: [Pt, Pt]; /** This shape is the nth arc inside. */ arc?: number; /** This shape is the value of that field. */ value?: string };

export type Ent = { cad?: CadTag; /** What it stands for in the design, so a click on the sheet finds it on the roof. Never exported. */ ref?: string; /** Layer of the DXF instead of `l`, for layers a person made. */ as?: { name: string; aci: number }; /** A colour of its own, an AutoCAD number. */ aci?: number; /** Which of `View.panes` shows it; the CAD file puts it in the model. */ v?: number; /** Line width in mm of paper instead of the layer's (the width of the box for an image); `wide` when it is the true width of a thing drawn. */ w?: number; wide?: true } & (
  /** A raster picture. `rings` are its outlines, 0 to 1 within the box, for the CAD file, which holds no picture. */
  | { k: "image"; l: Layer; x: number; y: number; w: number; h: number; data: string; name?: string; rings?: number[][] }
  | { k: "line"; l: Layer; pts: Pt[]; close?: boolean; fill?: string; /** Belongs to the dimension whose number comes next. */ part?: true; /** Parts the panes of a sheet; dropped when the sheet is cut into pages. */ divider?: true; /** Corners and bulges, so CAD keeps arcs as arcs. */ raw?: { pts: Pt[]; bulge: number[] } }
  | { k: "circle"; l: Layer; x: number; y: number; r: number; fill?: string }
  | { k: "area"; l: Layer; rings: Pt[][]; fill: string; /** A mask: CAD keeps it as a wipeout. */ wipe?: true }
  | { k: "text"; l: Layer; x: number; y: number; h: number; t: string; a?: "m" | "e"; rot?: number; b?: boolean; clear?: boolean; dim?: Dim });
/** A dimension as CAD keeps it: from a to b, its line through `at`, turned clockwise from horizontal, and the true size. */
export interface Dim { a: Pt; b: Pt; at: Pt; turn: number; mm: number; /** Decimals, and units of the number for each millimetre. */ dp?: number; per?: number; /** The number was dragged. */ moved?: true }

/** Where the drawing's own millimetres land on paper. */
export interface View { scale: number; px: number; py: number; mx: number; my: number; /** The part of the sheet that shows the roof; everything outside it belongs to the paper. */ pane?: { x0: number; y0: number; x1: number; y1: number }; /** Several windows on the roof, each with its own scale, on a sheet somebody composed. */ panes?: Pane[] }
export interface Pane { x0: number; y0: number; x1: number; y1: number; scale: number; px: number; py: number; mx: number; my: number }
export const PAPER_VIEW: View = { scale: 1, px: 0, py: 0, mx: 0, my: 0 };

/** Paper width of a line of text with capitals `h` high. Measured generously, so nothing runs out of its cell. */
export const textW = (t: string, h: number, bold?: boolean) => t.length * h * (bold ? 0.9 : 0.8);
export function wrapText(t: string, w: number, h: number): string[] {
  const out: string[] = [];
  for (const word of t.split(" ")) { const last = out.at(-1); if (last === undefined || textW(`${last} ${word}`, h) > w) out.push(word); else out[out.length - 1] = `${last} ${word}`; }
  return out;
}
/** No lettering is composed smaller than this, in mm of an A3 sheet; larger paper prints it larger. */
export const MIN_TEXT = 1.8;
/** The width a line really takes in the drawing font, for deciding whether it has to shrink or wrap. */
export const tightW = (t: string, h: number, bold?: boolean) => t.length * h * (bold ? 0.83 : 0.73);
/** All of a text in lines no wider than `w`; a word longer than the line is broken. */
export function wrapCell(t: string, w: number, h: number, bold?: boolean): string[] {
  const n = Math.max(1, Math.floor(w / tightW("x", h, bold))), out: string[] = [];
  for (const word of t.split(" ").flatMap((s) => s.match(new RegExp(`.{1,${n}}`, "g")) ?? [""])) { const last = out.at(-1); if (last === undefined || `${last} ${word}`.length > n) out.push(word); else out[out.length - 1] = `${last} ${word}`; }
  return out;
}
/** Smaller letters first, then dots: a cut text must look cut. */
export function fitText(t: string, w: number, h: number, bold?: boolean): { t: string; h: number } {
  const small = Math.max(MIN_TEXT, Math.min(h, (h * w) / Math.max(tightW(t, h, bold), 0.01)));
  const n = Math.floor(w / tightW("x", small, bold) + 1e-6);
  return { h: small, t: t.length > n ? `${t.slice(0, Math.max(1, n - 2))}..` : t };
}

export class Pen {
  readonly ents: Ent[] = [];
  constructor(public view: View = PAPER_VIEW) {}
  X = (x: number) => this.view.px + (x - this.view.mx) / this.view.scale;
  Y = (y: number) => this.view.py + (y - this.view.my) / this.view.scale;
  at = (p: Pt): Pt => ({ x: this.X(p.x), y: this.Y(p.y) });
  line(l: Layer, ...pts: Array<[number, number]>) { this.ents.push({ k: "line", l, pts: pts.map(([x, y]) => ({ x, y })) }); }
  shape(l: Layer, pts: Pt[], fill?: string) { this.ents.push({ k: "line", l, pts, close: true, fill }); }
  box(l: Layer, x: number, y: number, w: number, h: number, fill?: string) { this.shape(l, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], fill); }
  circle(l: Layer, x: number, y: number, r: number, fill?: string) { this.ents.push({ k: "circle", l, x, y, r, fill }); }
  text(x: number, y: number, t: string, o: { h?: number; a?: "m" | "e"; rot?: number; b?: boolean; clear?: boolean; l?: Layer; w?: number } = {}) {
    if (!t) return;
    const f = o.w ? fitText(t, o.w, o.h ?? MIN_TEXT, o.b) : { t, h: Math.max(MIN_TEXT, o.h ?? MIN_TEXT) };
    this.ents.push({ k: "text", l: o.l ?? "TEKS", x, y, h: f.h, t: f.t, a: o.a, rot: o.rot, b: o.b, clear: o.clear });
  }
  /** Lines of text, returns the y below them. */
  lines(x: number, y: number, w: number, t: string, h = 1.8): number {
    const all = wrapText(t, w, h);
    all.forEach((s, i) => this.text(x, y + i * h * 1.65, s, { h }));
    return y + all.length * h * 1.65;
  }
  /** Everything drawn since `from` stands for this. */
  mark(from: number, ref: string) { for (const e of this.ents.slice(from)) e.ref = ref; }
  // The same, in millimetres of the roof.
  mBox(l: Layer, b: TurnedBox, fill?: string) { this.shape(l, corners(b).map(this.at), fill); }
  mLine(l: Layer, pts: Pt[], close = false) { this.ents.push({ k: "line", l, pts: pts.map(this.at), close }); }
}

/** Dimension with 45 degree ticks, value in whole millimetres above the line. `from` is where the measured edge is. */
export function dimension(p: Pen, dir: "x" | "y", a: number, b: number, at: number, from: number, mm: number, h = 1.8) {
  const s = Math.sign(at - from) || 1, t = 0.9, v = String(Math.round(mm)), mid = (a + b) / 2, tight = textW(v, h) > b - a;
  const pt = (u: number, w: number): [number, number] => (dir === "x" ? [u, w] : [w, u]), first = p.ents.length, P = (u: number, w: number): Pt => { const [x, y] = pt(u, w); return { x, y }; };
  for (const e of [a, b]) {
    p.line("UKURAN", pt(e, from + s), pt(e, at + s * 1.5));
    p.line("UKURAN", pt(e - t, at + (dir === "x" ? t : -t)), pt(e + t, at + (dir === "x" ? -t : t)));
  }
  p.line("UKURAN", pt(a, at), pt(b, at));
  // A value that does not fit between its ticks is turned across the line, and one without room for that stands behind the last tick.
  if (dir === "x" && b - a < h + 0.6) p.text(b + 1.5, at - 0.6, v, { h, l: "UKURAN", clear: true });
  else if (dir === "x") p.text(tight ? mid + h / 2 : mid, at - 1, v, { h, a: tight ? undefined : "m", rot: tight ? -90 : undefined, l: "UKURAN" });
  else p.text(tight ? at - 1 : at - 1, tight ? mid + h / 2 : mid, v, { h, a: tight ? "e" : "m", rot: tight ? undefined : -90, l: "UKURAN" });
  for (const e of p.ents.slice(first)) if (e.k === "line") e.part = true; else if (e.k === "text") e.dim = { a: P(a, from), b: P(b, from), at: P(a, at), turn: dir === "x" ? 0 : -90, mm };
}

/** A chain of dimensions between edges; edges closer than 2,5 mm on paper cannot carry a value of their own and are joined. Returns whether it was drawn. */
export function chain(p: Pen, dir: "x" | "y", edges: number[], at: number, from: number): boolean {
  const on = dir === "x" ? p.X : p.Y, out: number[] = [];
  const sorted = [...edges].sort((a, b) => a - b), last = sorted.at(-1)!;
  for (const e of sorted) if (!out.length || on(e) - on(out[out.length - 1]) >= 2.5) out.push(e);
  if (out.length > 1 && last - out[out.length - 1] > 1) out[out.length - 1] = last;
  if (out.length < 3 || out.length > 24) return false;
  for (let i = 1; i < out.length; i++) dimension(p, dir, on(out[i - 1]), on(out[i]), at, from, out[i] - out[i - 1]);
  return true;
}
