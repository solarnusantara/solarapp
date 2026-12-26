// A client's own title block, read from a CAD file: its lines and lettering are drawn as they are, and the
// drafter says where the values of each sheet stand on it.
import { parseDxf } from "../dxf";
import { PAPERS } from "./paper";
import { MIN_TEXT, fitText, textW, wrapCell, type Pen } from "./pen";

export const CLIENT_FIELDS = { project: "Proyek", client: "Klien", address: "Alamat proyek", title: "Judul gambar", no: "Nomor gambar", sheet: "Lembar ke", scale: "Skala", rev: "Revisi", date: "Tanggal terbit", status: "Status", made: "Dibuat oleh", checked: "Diperiksa oleh", approved: "Disetujui oleh", capacity: "Kapasitas", history: "Tabel revisi" } as const;
export type ClientField = keyof typeof CLIENT_FIELDS;
/** Where a value stands: fractions of the drawing from its top left, and the letter height in mm on A3. */
export interface Mark { x: number; y: number; h: number }
/**
 * `sheet`: the file is a whole frame and takes the place of ours. `box`: it is the title block alone and takes
 * the place of ours in the corner. Lines are x, y in ten thousandths of the drawing; `aspect` is width over height.
 */
export interface ClientKop { name: string; mode: "sheet" | "box"; aspect: number; lines: number[][]; texts: Array<{ x: number; y: number; h: number; t: string; rot?: number; a?: "m" | "e" }>; marks: Partial<Record<ClientField, Mark>>; /** Where a whole frame leaves room for our drawing, when the drafter set it; detected otherwise. Fractions of the drawing. */ area?: Box }

/** The layout document carries the drawing, so it has to stay small. */
export const MAX_POINTS = 6000, MAX_TEXTS = 400;
const F = 10000;

export function clientFromDxf(dxf: string, name: string): ClientKop {
  const d = parseDxf(dxf), { x, y, w, h } = d.box;
  const points = d.paths.reduce((n, p) => n + p.pts.length, 0);
  if (points > MAX_POINTS || d.texts.length > MAX_TEXTS) throw new Error("Gambar kop ini terlalu rinci. Sisakan garis dan tulisan kop saja di CAD, simpan ulang, lalu unggah lagi.");
  const mm = d.mmPerUnit ?? 1, aspect = w / h;
  // A frame is the shape of an A sheet and at least as large as A4.
  const mode = aspect > 1.33 && aspect < 1.5 && w * mm >= 250 ? "sheet" : "box";
  const u = (v: number) => Math.round(((v - x) / w) * F), down = (v: number) => Math.round(((y + h - v) / h) * F);
  return {
    name: name.slice(0, 120), mode, aspect, marks: {},
    lines: d.paths.map((p) => p.pts.flatMap(([a, b]) => [u(a), down(b)])),
    // Letter height as a share of the drawing's height; the point of a text is put on its baseline.
    texts: d.texts.map((t) => ({ x: u(t.x), y: down(t.y - t.h * t.ay), h: Math.round((t.h / h) * F * 10) / 10, t: t.t.slice(0, 200), ...(t.rot && { rot: -t.rot }), ...(t.ax && { a: t.ax === 1 ? ("e" as const) : ("m" as const) }) })),
  };
}

const n = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function clientKopOf(v: any): ClientKop | null {
  if (!v || !Array.isArray(v.lines) || !Array.isArray(v.texts) || !(v.aspect > 0) || (v.mode !== "sheet" && v.mode !== "box")) return null;
  const marks: ClientKop["marks"] = {};
  for (const k of Object.keys(CLIENT_FIELDS) as ClientField[]) { const m = v.marks?.[k]; if (m && n(m.x) && n(m.y) && n(m.h) && m.h > 0) marks[k] = { x: m.x, y: m.y, h: m.h }; }
  const a = v.area, area = a && [a.x, a.y, a.w, a.h].every(n) && a.x >= 0 && a.y >= 0 && a.w > 0.05 && a.h > 0.05 && a.x + a.w <= 1.001 && a.y + a.h <= 1.001 ? { area: { x: a.x, y: a.y, w: a.w, h: a.h } } : {};
  return {
    name: String(v.name ?? "").slice(0, 120), mode: v.mode, aspect: v.aspect, marks, ...area,
    lines: v.lines.filter((l: unknown) => Array.isArray(l) && l.length >= 4 && l.length % 2 === 0 && l.every(n)).slice(0, MAX_POINTS),
    texts: v.texts.filter((t: any) => t && n(t.x) && n(t.y) && n(t.h) && t.h > 0 && typeof t.t === "string").slice(0, MAX_TEXTS),
  };
}

export interface Box { x: number; y: number; w: number; h: number }
/** Where the drawing lies on a sheet: all of it for a frame, else in the corner where our block stands. */
export function placeOf(k: ClientKop, sheet: { w: number; h: number }, block: Box): Box {
  if (k.mode === "sheet") { const w = Math.min(sheet.w, sheet.h * k.aspect), h = w / k.aspect; return { x: (sheet.w - w) / 2, y: (sheet.h - h) / 2, w, h }; }
  const w = Math.min(block.w, block.h * k.aspect), h = w / k.aspect;
  return { x: block.x + block.w - w, y: block.y + block.h - h, w, h };
}

/** The largest rectangle of the frame with no line and no lettering in it, in fractions of the drawing. */
export function freeArea(k: ClientKop): Box {
  const N = 200, cell = F / N, used = new Uint8Array(N * N);
  const mark = (x: number, y: number) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); if (i >= 0 && i < N && j >= 0 && j < N) used[j * N + i] = 1; };
  for (const l of k.lines) for (let s = 0; s + 3 < l.length; s += 2) {
    const [x0, y0, x1, y1] = l.slice(s, s + 4), steps = Math.max(1, Math.ceil((2 * Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) / cell));
    for (let i = 0; i <= steps; i++) mark(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
  }
  for (const t of k.texts) {
    const w = textW(t.t, t.h) / k.aspect, from = t.a === "m" ? t.x - w / 2 : t.a === "e" ? t.x - w : t.x;
    for (let x = from; x <= from + w; x += cell / 2) for (let y = t.y - t.h; y <= t.y; y += cell / 2) mark(x, y);
  }
  // Largest empty rectangle: the height of free cells above each cell, then the widest run for every height.
  const tall = new Array<number>(N + 1).fill(0);
  let best = { area: 0, i: 0, j: 0, w: N, h: N };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) tall[i] = used[j * N + i] ? 0 : tall[i] + 1;
    const open: number[] = [];
    for (let i = 0; i <= N; i++) {
      while (open.length && tall[open[open.length - 1]] >= tall[i]) {
        const h = tall[open.pop()!], left = open.length ? open[open.length - 1] + 1 : 0;
        if (h * (i - left) > best.area) best = { area: h * (i - left), i: left, j: j - h + 1, w: i - left, h };
      }
      open.push(i);
    }
  }
  // One cell clear of whatever bounds it.
  return { x: (best.i + 1) / N, y: (best.j + 1) / N, w: Math.max(1, best.w - 2) / N, h: Math.max(1, best.h - 2) / N };
}
/** Every sheet asks, so the detection is kept for as long as the drawing it was made from. */
const found = new WeakMap<ClientKop, Box>();
export function areaOf(k: ClientKop): Box {
  if (k.area) return k.area;
  let a = found.get(k);
  if (!a) found.set(k, (a = freeArea(k)));
  return a;
}

/** How far the cell of a mark reaches: to the next upright line on its right and the next level line under it, in ten thousandths. */
function cellOf(k: ClientKop, x: number, y: number): { right: number; below: number } {
  let right = F, below = F;
  for (const l of k.lines) for (let s = 0; s + 3 < l.length; s += 2) {
    const [x0, y0, x1, y1] = l.slice(s, s + 4);
    if (Math.abs(x1 - x0) < 20 && x0 > x + 20 && Math.min(y0, y1) <= y && Math.max(y0, y1) >= y) right = Math.min(right, x0);
    if (Math.abs(y1 - y0) < 20 && y0 >= y && Math.min(x0, x1) <= x && Math.max(x0, x1) >= x) below = Math.min(below, y0);
  }
  return { right, below };
}
/** Clear space kept between the lowest baseline of a value and the line under its cell, mm. */
const PADDING = 1.6;
/** A value inside its cell: on more lines where there is room under it, else smaller, down to what can still be read. */
function inCell(t: string, w: number, room: number, h: number): { lines: string[]; h: number } {
  for (let size = h; size >= MIN_TEXT; size -= 0.1) {
    const lines = wrapCell(t, w, size);
    // Under the last baseline its descenders still need a quarter of a letter.
    if ((lines.length - 1) * size * 1.3 + size * 0.3 <= room) return { lines, h: size };
  }
  // As many lines as the cell holds; the last takes what is left, cut visibly.
  const all = wrapCell(t, w, MIN_TEXT), n = Math.max(1, 1 + Math.floor((room - MIN_TEXT * 0.3) / (MIN_TEXT * 1.3)));
  return { lines: [...all.slice(0, n - 1), fitText(all.slice(n - 1).join(" "), w, MIN_TEXT).t], h: MIN_TEXT };
}

export function drawClientKop(p: Pen, k: ClientKop, at: Box, values: Partial<Record<ClientField, string>>, history: string[][] = []) {
  const X = (v: number) => at.x + (v / F) * at.w, Y = (v: number) => at.y + (v / F) * at.h;
  for (const l of k.lines) p.ents.push({ k: "line", l: "KOP", pts: Array.from({ length: l.length / 2 }, (_, i) => ({ x: X(l[2 * i]), y: Y(l[2 * i + 1]) })) });
  // The client's own lettering is artwork: it keeps the size it has in the file.
  for (const t of k.texts) p.ents.push({ k: "text", l: "TEKS", x: X(t.x), y: Y(t.y), t: t.t, h: (t.h / F) * at.h, a: t.a, rot: t.rot });
  // Letter heights were chosen on A3; a larger frame takes them along.
  const grow = k.mode === "sheet" ? at.w / PAPERS.A3.w : 1;
  for (const [key, m] of Object.entries(k.marks) as Array<[ClientField, Mark]>) {
    const x = at.x + m.x * at.w, y = at.y + m.y * at.h, h = m.h * grow;
    const c = cellOf(k, m.x * F, m.y * F - 1), w = Math.max(4, (c.right / F - m.x) * at.w - 1), room = Math.max(0, (c.below / F - m.y) * at.h - PADDING);
    if (key === "history") history.forEach((r, i) => p.text(x, y + i * h * 1.65, r.filter(Boolean).join("  "), { h, w }));
    else if (values[key]) { const f = inCell(values[key]!, w, room, h); f.lines.forEach((l, i) => p.text(x, y + i * f.h * 1.3, l, { h: f.h })); }
  }
}
