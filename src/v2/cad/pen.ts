// One drawing, two outputs: every sheet is a list of simple shapes in millimetres of paper, and the screen,
// the PDF and the DXF are all made from that list, so they cannot differ.
import type { TurnedBox } from "../../pv/turned";
import { corners } from "../../pv/turned";

export interface Pt { x: number; y: number }

/** Widths follow ISO 128-20 (wide : narrow = 2 : 1, frame 0,7 mm as ISO 5457 asks). `dash` is in mm of paper. */
export const LAYERS = {
  BINGKAI: { pen: 0.7, aci: 7 }, KOP: { pen: 0.35, aci: 7 }, KOP_TIPIS: { pen: 0.18, aci: 8 }, TEKS: { pen: 0.25, aci: 7 },
  UKURAN: { pen: 0.18, aci: 2 }, BATAS_AREA: { pen: 0.35, aci: 6, dash: [8, 1.5, 1.5, 1.5, 1.5, 1.5] }, SEGMEN: { pen: 0.5, aci: 7 }, PENGHALANG: { pen: 0.35, aci: 1 }, JALUR_JALAN: { pen: 0.18, aci: 1, dash: [2.5, 1.2] },
  PV_MODUL: { pen: 0.18, aci: 5 }, PV_BLOK: { pen: 0.35, aci: 7 }, STRING: { pen: 0.35, aci: 4 }, SISA_MODUL: { pen: 0.35, aci: 1 },
  REL: { pen: 0.35, aci: 4 }, TIANG: { pen: 0.35, aci: 30 }, DUDUKAN: { pen: 0.25, aci: 30 },
  INVERTER: { pen: 0.5, aci: 7 }, KABEL_AC: { pen: 0.5, aci: 1 }, KABEL_DC: { pen: 0.35, aci: 4 }, PE: { pen: 0.35, aci: 3, dash: [5, 1.2, 1, 1.2] }, BONDING: { pen: 0.35, aci: 3 },
  TALI_PENGAMAN: { pen: 0.35, aci: 30, dash: [4, 1] }, PIPA_AIR: { pen: 0.35, aci: 5 }, TRAY_KABEL: { pen: 0.5, aci: 6, dash: [3, 1, 1, 1] },
  LOGO: { pen: 0, aci: 5 }, BUSBAR: { pen: 1, aci: 7 }, SIMBOL: { pen: 0.35, aci: 7 }, BELUM_ADA: { pen: 0.25, aci: 8, dash: [2, 1.2] }, BATAS_PANEL: { pen: 0.25, aci: 8, dash: [6, 1.5, 1, 1.5] },
  TANAH: { pen: 0.7, aci: 30 }, RANGKA: { pen: 0.35, aci: 7 }, FONDASI: { pen: 0.35, aci: 8, dash: [2.5, 1.2] },
  // Free drawing, one per line type; a person's own layer name travels in `as`.
  GAMBAR: { pen: 0.25, aci: 7 }, GAMBAR_PUTUS: { pen: 0.25, aci: 7, dash: [3, 1.5] }, GAMBAR_SUMBU: { pen: 0.25, aci: 7, dash: [8, 1.5, 1.5, 1.5] }, GAMBAR_TITIK: { pen: 0.25, aci: 7, dash: [0.5, 1.2] },
} as const satisfies Record<string, { pen: number; aci: number; dash?: readonly number[] }>;
export type Layer = keyof typeof LAYERS;

export type Ent = { /** Layer of the DXF instead of `l`, for layers a person made. */ as?: { name: string; aci: number } } & (
  | { k: "line"; l: Layer; pts: Pt[]; close?: boolean; fill?: string }
  | { k: "circle"; l: Layer; x: number; y: number; r: number; fill?: string }
  | { k: "area"; l: Layer; rings: Pt[][]; fill: string }
  | { k: "text"; l: Layer; x: number; y: number; h: number; t: string; a?: "m" | "e"; rot?: number; b?: boolean; clear?: boolean });

/** Where the drawing's own millimetres land on paper. */
export interface View { scale: number; px: number; py: number; mx: number; my: number }
export const PAPER_VIEW: View = { scale: 1, px: 0, py: 0, mx: 0, my: 0 };

/** Paper width of a line of text with capitals `h` high. Measured generously, so nothing runs out of its cell. */
export const textW = (t: string, h: number) => t.length * h * 0.8;
export function wrapText(t: string, w: number, h: number): string[] {
  const out: string[] = [];
  for (const word of t.split(" ")) { const last = out.at(-1); if (last === undefined || textW(`${last} ${word}`, h) > w) out.push(word); else out[out.length - 1] = `${last} ${word}`; }
  return out;
}
/** Smaller letters first, then dots: a cut text must look cut. */
export function fitText(t: string, w: number, h: number): { t: string; h: number } {
  const small = Math.max(1.4, Math.min(h, (h * w) / Math.max(textW(t, h), 0.01)));
  const n = Math.floor(w / (small * 0.8));
  return { h: small, t: t.length > n ? `${t.slice(0, Math.max(1, n - 2))}..` : t };
}

export class Pen {
  readonly ents: Ent[] = [];
  constructor(readonly view: View = PAPER_VIEW) {}
  X = (x: number) => this.view.px + (x - this.view.mx) / this.view.scale;
  Y = (y: number) => this.view.py + (y - this.view.my) / this.view.scale;
  at = (p: Pt): Pt => ({ x: this.X(p.x), y: this.Y(p.y) });
  line(l: Layer, ...pts: Array<[number, number]>) { this.ents.push({ k: "line", l, pts: pts.map(([x, y]) => ({ x, y })) }); }
  shape(l: Layer, pts: Pt[], fill?: string) { this.ents.push({ k: "line", l, pts, close: true, fill }); }
  box(l: Layer, x: number, y: number, w: number, h: number, fill?: string) { this.shape(l, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], fill); }
  circle(l: Layer, x: number, y: number, r: number, fill?: string) { this.ents.push({ k: "circle", l, x, y, r, fill }); }
  text(x: number, y: number, t: string, o: { h?: number; a?: "m" | "e"; rot?: number; b?: boolean; clear?: boolean; l?: Layer; w?: number } = {}) {
    if (!t) return;
    const f = o.w ? fitText(t, o.w, o.h ?? 1.8) : { t, h: o.h ?? 1.8 };
    this.ents.push({ k: "text", l: o.l ?? "TEKS", x, y, h: f.h, t: f.t, a: o.a, rot: o.rot, b: o.b, clear: o.clear });
  }
  /** Lines of text, returns the y below them. */
  lines(x: number, y: number, w: number, t: string, h = 1.8): number {
    const all = wrapText(t, w, h);
    all.forEach((s, i) => this.text(x, y + i * h * 1.65, s, { h }));
    return y + all.length * h * 1.65;
  }
  // The same, in millimetres of the roof.
  mBox(l: Layer, b: TurnedBox, fill?: string) { this.shape(l, corners(b).map(this.at), fill); }
  mLine(l: Layer, pts: Pt[], close = false) { this.ents.push({ k: "line", l, pts: pts.map(this.at), close }); }
}

/** Dimension with 45 degree ticks, value in whole millimetres above the line. `from` is where the measured edge is. */
export function dimension(p: Pen, dir: "x" | "y", a: number, b: number, at: number, from: number, mm: number, h = 1.8) {
  const s = Math.sign(at - from) || 1, t = 0.9, v = String(Math.round(mm)), mid = (a + b) / 2, tight = textW(v, h) > b - a;
  const pt = (u: number, w: number): [number, number] => (dir === "x" ? [u, w] : [w, u]);
  for (const e of [a, b]) {
    p.line("UKURAN", pt(e, from + s), pt(e, at + s * 1.5));
    p.line("UKURAN", pt(e - t, at + (dir === "x" ? t : -t)), pt(e + t, at + (dir === "x" ? -t : t)));
  }
  p.line("UKURAN", pt(a, at), pt(b, at));
  // A value that does not fit between its ticks is turned across the line.
  if (dir === "x") p.text(tight ? mid + h / 2 : mid, at - 1, v, { h, a: tight ? undefined : "m", rot: tight ? -90 : undefined, l: "UKURAN" });
  else p.text(tight ? at - 1 : at - 1, tight ? mid + h / 2 : mid, v, { h, a: tight ? "e" : "m", rot: tight ? undefined : -90, l: "UKURAN" });
}

/** A chain of dimensions between edges; edges closer than 2 mm on paper cannot carry a value and are joined. Returns whether it was drawn. */
export function chain(p: Pen, dir: "x" | "y", edges: number[], at: number, from: number): boolean {
  const on = dir === "x" ? p.X : p.Y, out: number[] = [];
  const sorted = [...edges].sort((a, b) => a - b), last = sorted.at(-1)!;
  for (const e of sorted) if (!out.length || on(e) - on(out[out.length - 1]) >= 2) out.push(e);
  if (out.length > 1 && last - out[out.length - 1] > 1) out[out.length - 1] = last;
  if (out.length < 3 || out.length > 24) return false;
  for (let i = 1; i < out.length; i++) dimension(p, dir, on(out[i - 1]), on(out[i]), at, from, out[i] - out[i - 1]);
  return true;
}

// ---------------------------------------------------------------- DXF

const TYPES: Record<string, string> = {};
for (const [name, l] of Object.entries(LAYERS)) if ("dash" in l) TYPES[name] = `GARIS_${name}`;
// R12 is an 8-bit format: characters outside ASCII come out as noise.
const ascii = (t: string) => t.replace(/°/g, "%%d").replace(/×/g, "x").replace(/Ω/g, "ohm").replace(/[−–]/g, "-").replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/·/g, ".").replace(/Δ/g, "d").replace(/Σ/g, "jumlah ").replace(/Ø/g, "%%c").normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
const r = (v: number) => Number(v.toFixed(2)) + 0;

/** AutoCAD R12 text, which every CAD program reads. The drawing is 1:1 in millimetres with y up; frame and letters are enlarged by the scale. */
export function toDxf(ents: Ent[], view: View, lineScale = view.scale): string {
  const X = (x: number) => r(view.mx + (x - view.px) * view.scale), Y = (y: number) => r(-(view.my + (y - view.py) * view.scale)), S = (n: number) => r(n * view.scale);
  const used = (Object.keys(LAYERS) as Layer[]).filter((l) => ents.some((e) => e.l === l)), typed = used.filter((l) => TYPES[l]);
  const own = (e: Ent) => (e.as ? ascii(e.as.name).replace(/[<>/\\":;?*|=,']/g, "_").trim().toUpperCase() || e.l : e.l);
  const table = new Map<string, { aci: number; type: string }>(ents.map((e) => [own(e), { aci: e.as?.aci ?? LAYERS[e.l].aci, type: TYPES[e.l] ?? "CONTINUOUS" }]));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of ents) for (const p of e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : [e]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const low = [10, X(x0), 20, Y(y1)], high = [10, X(x1), 20, Y(y0)];
  const o: Array<string | number> = [
    0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$LTSCALE", 40, lineScale, 9, "$EXTMIN", ...low, 9, "$EXTMAX", ...high, 9, "$LIMMIN", ...low, 9, "$LIMMAX", ...high, 0, "ENDSEC",
    0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LTYPE", 70, typed.length + 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0,
  ];
  for (const l of typed) { const d = (LAYERS[l] as { dash: readonly number[] }).dash; o.push(0, "LTYPE", 2, TYPES[l], 70, 0, 3, TYPES[l], 72, 65, 73, d.length, 40, r(d.reduce((a, b) => a + b, 0))); d.forEach((v, i) => o.push(49, i % 2 ? -v : v)); }
  o.push(0, "ENDTAB", 0, "TABLE", 2, "LAYER", 70, table.size);
  for (const [name, l] of table) o.push(0, "LAYER", 2, name, 70, 0, 62, l.aci, 6, l.type);
  o.push(0, "ENDTAB", 0, "TABLE", 2, "STYLE", 70, 1, 0, "STYLE", 2, "TEKNIK", 70, 0, 40, 0, 41, 0.8, 50, 0, 71, 0, 42, 2.5, 3, "isocp.shx", 4, "", 0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  const poly = (l: string, pts: Pt[], close: boolean) => {
    o.push(0, "POLYLINE", 8, l, 66, 1, 70, close ? 1 : 0, 10, 0, 20, 0, 30, 0);
    for (const p of pts) o.push(0, "VERTEX", 8, l, 10, X(p.x), 20, Y(p.y), 30, 0);
    o.push(0, "SEQEND", 8, l);
  };
  for (const e of ents) {
    const l = own(e);
    if (e.k === "area") for (const ring of e.rings) poly(l, ring, true);
    else if (e.k === "circle") o.push(0, "CIRCLE", 8, l, 10, X(e.x), 20, Y(e.y), 30, 0, 40, S(e.r));
    else if (e.k === "text") {
      const j = e.a === "m" ? 1 : e.a === "e" ? 2 : 0;
      o.push(0, "TEXT", 8, l, 10, X(e.x), 20, Y(e.y), 30, 0, 40, S(e.h), 1, ascii(e.t), 50, -(e.rot ?? 0) + 0, 41, 0.8, 7, "TEKNIK");
      if (j) o.push(72, j, 11, X(e.x), 21, Y(e.y), 31, 0);
    } else if (e.pts.length === 2 && !e.close) o.push(0, "LINE", 8, l, 10, X(e.pts[0].x), 20, Y(e.pts[0].y), 30, 0, 11, X(e.pts[1].x), 21, Y(e.pts[1].y), 31, 0);
    else {
      if (e.fill === "solid" && e.pts.length === 4) { const [a, b, c, d] = e.pts; o.push(0, "SOLID", 8, l, 10, X(a.x), 20, Y(a.y), 30, 0, 11, X(b.x), 21, Y(b.y), 31, 0, 12, X(d.x), 22, Y(d.y), 32, 0, 13, X(c.x), 23, Y(c.y), 33, 0); }
      poly(l, e.pts, !!e.close);
    }
  }
  o.push(0, "ENDSEC", 0, "EOF");
  return o.join("\r\n") + "\r\n";
}
