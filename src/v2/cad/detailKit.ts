// One detail on a sheet: drawn in real millimetres with y up, placed in its own box at a standard scale.
// Line weights: cut roof and concrete 0,5 (SEGMEN), parts 0,35 (RANGKA), hatching, leaders and dimensions 0,18.
import { K, STRIP_X, TITLE } from "./frame";
import { dimension, textW, wrapText, Pen, type Layer } from "./pen";

export interface Box { x: number; y: number; w: number; h: number }
export interface Item { n: number; text: string }
type XY = [number, number];

const SCALES = [1, 2, 2.5, 5, 10, 20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 500];
/** Room around the drawing for dimensions (left, below) and item balloons (right). */
const LEFT = 20, RIGHT = 16, TOP = 11;

export const mmText = (v: number | null | undefined, unit = "") => (v === null || v === undefined ? "belum ada" : `${Math.round(v * 10) / 10}${unit}`.replace(".", ","));

export class Detail {
  readonly scale: number;
  private x0: number; private y1: number;
  private items: Array<{ text: string; to: XY }> = [];
  private below = 0; private left = 0;
  private bottom: number; private listH: number;
  /** `real` is what has to fit, in millimetres; `labels` are the item texts, which get the room under the drawing. */
  readonly box: Box;
  constructor(readonly p: Pen, at: Box, readonly title: string, private real: Box, private labels: string[], o: { dimsBelow?: number; scale?: number } = {}) {
    // Boxes are given for an A3 sheet; on a larger one they share out the room that is left of the strip and above the title block.
    const sx = (STRIP_X - 25) / 279, sy = (TITLE.y - 12) / 229, box = (this.box = { x: 21 + (at.x - 21) * sx, y: 11 + (at.y - 11) * sy, w: at.w * sx, h: at.h * sy });
    const listW = box.w - 8, lines = labels.reduce((n, t) => n + wrapText(t, listW - 6, 1.8).length, 0);
    this.listH = lines * 3 + (labels.length ? 3 : 0);
    const under = 5 + (o.dimsBelow ?? 2) * 5.5, w = box.w - LEFT - RIGHT, h = box.h - TOP - under - this.listH;
    const need = Math.max(real.w / w, real.h / h);
    // The largest standard scale of the printed sheet that fits.
    this.scale = o.scale ?? (SCALES.find((s) => s * K >= need) ?? Math.ceil(need / K / 500) * 500) * K;
    this.x0 = box.x + LEFT + (w - real.w / this.scale) / 2;
    this.bottom = box.y + TOP + (h + real.h / this.scale) / 2;
    this.y1 = this.bottom;
    p.box("KOP_TIPIS", box.x, box.y, box.w, box.h);
    p.text(box.x + 3, box.y + 5, title.toUpperCase(), { h: 2.2, b: true, w: box.w - 32 });
    p.text(box.x + box.w - 3, box.y + 5, `Skala 1:${String(Math.round(this.scale * 100) / 100).replace(".", ",")}`, { h: 1.8, a: "e" });
  }
  X = (x: number) => this.x0 + (x - this.real.x) / this.scale;
  Y = (y: number) => this.y1 - (y - this.real.y) / this.scale;
  private at = (q: XY): XY => [this.X(q[0]), this.Y(q[1])];
  line(l: Layer, ...pts: XY[]) { this.p.line(l, ...pts.map(this.at)); }
  poly(l: Layer, pts: XY[], fill?: string) { this.p.shape(l, pts.map((q) => ({ x: this.X(q[0]), y: this.Y(q[1]) })), fill); }
  rect(l: Layer, x: number, y: number, w: number, h: number, fill?: string) { this.poly(l, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill); }
  circle(l: Layer, x: number, y: number, r: number, fill?: string) { this.p.circle(l, this.X(x), this.Y(y), r / this.scale, fill); }
  /** Concrete: 45 degree strokes with grains; insulation: zig-zag; cut steel or aluminium: close strokes. */
  hatch(kind: "concrete" | "insulation" | "metal" | "zone", x: number, y: number, w: number, h: number) {
    const x0 = this.X(x), x1 = this.X(x + w), y0 = this.Y(y + h), y1 = this.Y(y), H = y1 - y0;
    if (kind === "insulation") {
      const step = Math.max(1.2, H / 2), pts: XY[] = [];
      for (let a = x0, i = 0; a <= x1 + 1e-9; a += step, i++) pts.push([a, i % 2 ? y0 : y1]);
      if (pts.length > 1) this.p.line("KOP_TIPIS", ...pts);
      return;
    }
    const gap = kind === "metal" ? 0.9 : 2.6;
    for (let c = x0 - H + gap / 2; c < x1; c += gap) {
      const a = Math.max(x0, c), b = Math.min(x1, c + H);
      if (b - a > 0.15) this.p.line("KOP_TIPIS", [a, y1 - (a - c)], [b, y1 - (b - c)]);
    }
    if (kind === "concrete") for (let a = x0 + 2.4, i = 0; a < x1 - 1; a += 5.2, i++) if (H > 2.5) this.p.circle("KOP_TIPIS", a, y0 + H * (i % 2 ? 0.3 : 0.7), 0.35);
  }
  /** Horizontal dimension under the drawing; each level is one row lower. */
  dimX(a: number, b: number, from: number, text: string, level = 0) {
    this.below = Math.max(this.below, level + this.clear(level, (l) => this.dim("x", this.X(a), this.X(b), this.bottom + 5.5 + l * 5.5, this.Y(from), text)) + 1);
  }
  /** Vertical dimension left of the drawing; each level is one column further out. */
  dimY(a: number, b: number, from: number, text: string, level = 0) {
    const near = Math.min(this.X(this.real.x), this.X(from)) - 5;
    this.left = Math.max(this.left, level + this.clear(level, (l) => this.dim("y", this.Y(b), this.Y(a), Math.max(this.box.x + 4.5, near - l * 6), this.X(from), text)) + 1);
  }
  private dim(dir: "x" | "y", a: number, b: number, at: number, from: number, text: string) {
    // A value too long for its span is written past one end; where that leaves the box, it is centred instead.
    dimText(this.p, dir, a, b, at, from, text, dir === "y" && Math.min(a, b) - 1.5 - textW(text, 1.8) < this.box.y + 7);
  }
  private values: Array<[number, number, number, number]> = [];
  /** A value that would lie on an earlier one moves its dimension a level out. Returns how many levels it moved. */
  private clear(level: number, draw: (level: number) => void): number {
    const from = this.p.ents.length;
    for (let up = 0; ; up++) {
      draw(level + up);
      const e = this.p.ents.slice(from).find((x) => x.k === "text");
      if (e?.k !== "text") return up;
      // The box the lettering takes, turned or not.
      const w = textW(e.t, e.h), back = e.a === "m" ? w / 2 : e.a === "e" ? w : 0;
      const r: [number, number, number, number] = e.rot ? [e.x - e.h, e.y - w + back, e.x, e.y + back] : [e.x - back, e.y - e.h, e.x - back + w, e.y];
      if (up === 2 || !this.values.some((o) => r[0] < o[2] && o[0] < r[2] && r[1] < o[3] && o[1] < r[3])) { this.values.push(r); return up; }
      this.p.ents.length = from;
    }
  }
  /** A numbered part; its balloon goes to the right side and the text to the list under the drawing. */
  item(x: number, y: number) { this.items.push({ text: this.labels[this.items.length] ?? "", to: [this.X(x), this.Y(y)] }); }
  note(x: number, y: number, t: string, a?: "m" | "e") { this.p.text(this.X(x), this.Y(y), t, { h: 1.8, a, clear: true }); }
  /** Draws the balloons and the list. Call last. */
  end() {
    const p = this.p, bx = this.box.x + this.box.w - 7, order = this.items.map((it, i) => ({ ...it, n: i + 1 })).sort((a, b) => a.to[1] - b.to[1]);
    const top = this.box.y + TOP + 1, low = this.box.y + this.box.h - this.listH - 6, step = Math.min(8.5, (low - top) / Math.max(1, order.length - 1 || 1));
    let y = top;
    const ys = order.map((it, i) => (y = Math.max(i ? y + step : top, Math.min(it.to[1], low - step * (order.length - 1 - i)))));
    order.forEach((it, i) => {
      p.line("UKURAN", it.to, [bx - 7, ys[i]], [bx - 2.6, ys[i]]);
      p.circle("UKURAN", it.to[0], it.to[1], 0.4, "#111");
      p.circle("SIMBOL", bx, ys[i], 2.6, "#fff");
      p.text(bx, ys[i] + 0.9, String(it.n), { h: 2.2, a: "m", b: true });
    });
    let ly = this.box.y + this.box.h - this.listH + 1.5;
    this.labels.forEach((t, i) => {
      p.text(this.box.x + 3, ly, `${i + 1}.`, { h: 1.8, b: true });
      for (const s of wrapText(t, this.box.w - 14, 1.8)) { p.text(this.box.x + 8, ly, s, { h: 1.8 }); ly += 3; }
    });
  }
}

/** The dimension of the other sheets, with a text of our own: a sum of equal spacings, or a size nobody gave yet. */
export function dimText(p: Pen, dir: "x" | "y", a: number, b: number, at: number, from: number, text: string, centred = false) {
  const [lo, hi] = a < b ? [a, b] : [b, a], before = p.ents.length;
  dimension(p, dir, lo, hi, at, from, 0);
  p.ents.splice(before, p.ents.length - before, ...p.ents.slice(before).filter((e) => e.k !== "text"));
  if (!text) return;
  const mid = (lo + hi) / 2, tight = !centred && textW(text, 1.8) > hi - lo;
  if (dir === "x") p.text(tight ? hi + 1.5 : mid, at - 0.9, text, { h: 1.8, a: tight ? undefined : "m", l: "UKURAN", clear: true });
  else p.text(at - 0.9, tight ? lo - 1.5 : mid, text, { h: 1.8, a: tight ? undefined : "m", rot: -90, l: "UKURAN", clear: true });
}

/** Spacings in a row, equal neighbours written once: "300 + 7 × 1200 + 450". */
export function runsText(at: number[]): string {
  const gaps = at.slice(1).map((v, i) => Math.round(v - at[i])), out: Array<[number, number]> = [];
  for (const g of gaps) { const last = out[out.length - 1]; if (last && Math.abs(last[1] - g) <= 1) last[0]++; else out.push([1, g]); }
  return out.map(([n, g]) => (n > 1 ? `${n} × ${g}` : String(g))).join(" + ");
}
