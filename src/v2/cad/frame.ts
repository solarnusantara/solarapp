// A3 frame after ISO 5457, title block after ISO 7200, and the strip beside the drawing for legend, detail and notes.
import { SCALES, fitScale } from "../drawings";
import { num } from "../format";
import type { ReportMeta } from "../report";
import type { SheetTable } from "../sheets";
import { LOGO, LOGO_H } from "./logo";
import { MIN_TEXT, fitText, textW, tightW, wrapCell, wrapText, type Layer, type Pen } from "./pen";
import type { HistoryRow } from "../issue/model";
import { dateText, type Kop } from "./kop";
import { drawClientKop, placeOf, type ClientKop } from "./clientKop";

import { PAPERS, type PaperName } from "./paper";

export const A3 = PAPERS.A3;
/** Inside the 0,7 mm frame: 20 mm to file on the left, 10 mm elsewhere. */
export const FRAME = { x0: 20, y0: 10, x1: 410, y1: 287 };
export let STRIP_X = 304;
export const TITLE = { x: 230, y: 241, w: 180, h: 46 };
/** Room for one wide table. */
export let FULL_W = 382;
/** How much larger a sheet is printed than it is composed: every sheet is composed at A3 and printed to fill its paper. */
export let K = 1;
let paper: PaperName = "A3";
export const paperScale = (name: PaperName) => Math.min(PAPERS[name].w / A3.w, PAPERS[name].h / A3.h);
/** The paper the sheets will be printed on. Whoever changes it puts A3 back. */
// Scales are chosen standard on the printed paper, so a sheet composed at A3 carries them times K.
export function usePaper(name: PaperName) { paper = name; K = paperScale(name); }
export interface Room { x: number; y: number; w: number; h: number }
/** Moves the strip for what is drawn next; returns where it was, to put it back. */
export function useStrip(x: number) { const was = STRIP_X; STRIP_X = x; return was; }
/** Composes inside a room of this size, what a client's frame leaves free; nothing is kept in it for a title block. */
export function useRoom(room: Room | null) {
  FRAME.x1 = room ? FRAME.x0 + room.w : A3.w - 10; FRAME.y1 = room ? FRAME.y0 + room.h : A3.h - 10;
  STRIP_X = FRAME.x1 - 106; TITLE.x = FRAME.x1 - TITLE.w; TITLE.y = room ? FRAME.y1 : FRAME.y1 - TITLE.h;
}
/** Holds for every composition of a set with a client's frame, also the ones laid out on A3 and then cut into pages. */
export function useWidth(room: Room | null) { FULL_W = room ? Math.min(382, room.w - 8) : 382; }
const OWNER = "PT Tripower Solar Nusantara";

export interface TitleData { project: string; address: string; client: string; title: string; type: string; no: string; sheet: number; sheets: number; scale: string; capacity: string; meta: ReportMeta; date: string; /** Name of the company that owns the drawing, without a logo; left out for Solar Nusantara. */ owner?: string; /** Issued revisions of this sheet; the latest three are listed under the signatures. */ history?: HistoryRow[]; /** What the drafter set in the title block. */ kop?: Kop }

/** The values of this sheet on a client's title block. */
function onClient(p: Pen, k: ClientKop, t: TitleData) {
  const { meta: m, kop } = t, signer = (s: { name: string } | undefined, fallback: string) => s?.name || fallback;
  drawClientKop(p, k, placeOf(k, A3, TITLE), { project: t.project, client: t.client, address: t.address, title: t.title, no: t.no, sheet: t.sheet ? `${t.sheet} / ${t.sheets}` : "-", scale: t.scale, rev: m.rev || "0", date: t.date, status: m.status, made: m.prepared, checked: signer(kop?.checked, m.checked), approved: signer(kop?.approved, m.approved), capacity: t.capacity }, t.history?.slice(-3));
}

export function frame(p: Pen, t: TitleData) {
  // A whole frame of the client takes the place of ours.
  if (t.kop?.own?.mode === "sheet") return onClient(p, t.kop.own, t);
  const { x0, y0, x1, y1 } = FRAME;
  p.box("BINGKAI", x0, y0, x1 - x0, y1 - y0);
  // Grid reference: fields of 50 mm counted from the axes of the sheet, letters without I and O.
  p.box("KOP", x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
  const { w, h } = A3, cx = w / 2, cy = h / 2;
  const marks = (from: number, to: number, c: number) => { const out: number[] = []; for (let v = c - 50 * Math.floor((c - from) / 50); v < to; v += 50) if (v > from) out.push(v); return [from, ...out, to]; };
  const xs = marks(x0, x1, cx), ys = marks(y0, y1, cy);
  xs.slice(1).forEach((x, i) => { for (const y of [y0 - 5, y1]) { if (i < xs.length - 2 && x !== cx) p.line("KOP", [x, y], [x, y + 5]); p.text((xs[i] + x) / 2, y + 4.1, String(i + 1), { h: 3.2, a: "m" }); } });
  ys.slice(1).forEach((y, i) => { for (const x of [x0 - 5, x1]) { if (i < ys.length - 2 && y !== cy) p.line("KOP", [x, y], [x + 5, y]); p.text(x + 2.5, (ys[i] + y) / 2 + 1.6, "ABCDEFGHJKLM"[i], { h: 3.2, a: "m" }); } });
  // Centring marks end at the frame: inside it they ran through headings and table rows.
  for (const [a, b] of [[[cx, 5], [cx, 10]], [[cx, h - 5], [cx, h - 10]], [[15, cy], [20, cy]], [[w - 5, cy], [w - 10, cy]]] as const) p.line("BINGKAI", [...a], [...b]);
  p.text(x1, h - 1, paper, { h: 2.5, a: "e" });
  titleBlock(p, t);
}

export function titleBlock(p: Pen, t: TitleData) {
  if (t.kop?.own) return onClient(p, t.kop.own, t);
  const { x, y, w, h } = TITLE, v = (dx: number, a: number, b: number) => p.line("KOP", [x + dx, y + a], [x + dx, y + b]), hz = (dy: number, a = 0, b: number = w) => p.line("KOP", [x + a, y + dy], [x + b, y + dy]);
  p.box("KOP", x, y, w, h);
  const cell = (dx: number, dy: number, cw: number, label: string, value: string, vh = 2.5, bold = false) => {
    p.text(x + dx + 1.2, y + dy + 2.4, label, { h: MIN_TEXT, l: "KOP_TIPIS", w: cw - 2 });
    p.text(x + dx + 1.2, y + dy + 3.7 + vh, value, { h: vh, b: bold, w: cw - 2.4 });
  };
  v(80, 0, h); hz(12, 0, 80); hz(21, 0, 80); hz(28); hz(37, 80, w);
  const lw = 36, k = lw / 100, lx = x + 1.5, ly = y + (12 - LOGO_H * k) / 2;
  const custom = t.kop?.logo, company = t.kop?.company || t.owner, own = !custom && company === undefined, ox = own || custom ? 39 : 1.2;
  if (custom) {
    const s = Math.min(36 / custom.w, 9.6 / custom.h), cw = custom.w * s, ch = custom.h * s;
    p.ents.push({ k: "image", l: "LOGO", x: lx + (36 - cw) / 2, y: y + (12 - ch) / 2, w: cw, h: ch, data: custom.data, name: "logo", ...(custom.rings && { rings: custom.rings }) });
  }
  if (own) for (const { ink, rings } of LOGO) p.ents.push({ k: "area", l: "LOGO", fill: ink, rings: rings.map((r) => Array.from({ length: r.length / 2 }, (_, i) => ({ x: lx + r[2 * i] * k, y: ly + r[2 * i + 1] * k }))) });
  // A long address takes a second line before anything is cut off it; the lines above make room.
  const [head, ...tail] = t.kop?.address ? wrapCell(t.kop.address, 79.5 - ox, MIN_TEXT) : [], lines = [head, tail.join(" ")].filter(Boolean), up = lines.length > 1 ? 1.2 : 0;
  p.text(x + ox, y + 4 - up, "Pemilik dokumen", { h: MIN_TEXT, l: "KOP_TIPIS" });
  p.text(x + ox, y + 7 - up, company ?? OWNER, { h: 2, b: true, w: 79.5 - ox });
  lines.forEach((l, i) => p.text(x + ox, y + 9.4 - up + i * 2.2, l, { h: MIN_TEXT, w: 79.5 - ox }));
  // Three lines at most. The address keeps to two by losing whole parts from its end; the cover sheet has all of it.
  const lines2 = (a: string) => wrapCell(a, 77.6, MIN_TEXT);
  let short = t.address;
  while (lines2(short).length > 2 && short.includes(",")) short = short.slice(0, short.lastIndexOf(","));
  if (tightW(t.project, 2.2, true) <= 77.6 && tightW(t.address, MIN_TEXT) <= 77) {
    cell(0, 12, 80, "Proyek", t.project, 2.2, true);
    p.text(x + 1.2, y + 20.6, t.address, { h: MIN_TEXT });
  } else {
    const at = lines2(short), address = at.length > 2 ? [at[0], at.slice(1).join(" ")] : at.filter(Boolean);
    const named = wrapCell(t.project, 77.6, MIN_TEXT, true), name = address.length < 2 && named.length > 1 ? [named[0], named.slice(1).join(" ")] : [t.project];
    const said = [...name.map((l) => ({ l, b: true })), ...address.map((l) => ({ l, b: false }))];
    if (said.length < 3) p.text(x + 1.2, y + 14.2, "Proyek", { h: MIN_TEXT, l: "KOP_TIPIS" });
    said.forEach((s, i) => p.text(x + 1.2, y + 19.9 - (said.length - 1 - i) * 2.7, s.l, { h: MIN_TEXT, b: s.b, w: 77.6 }));
  }
  cell(0, 21, 80, "Klien", t.client, 2.2);
  cell(0, 28, 80, `Jenis dokumen: ${t.type}`, t.title, 3.5, true);
  p.text(x + 1.2, y + 44, t.capacity, { h: 1.8, w: 77 });
  // Who made, checked and approved it. An empty cell is there to be signed.
  // With issued revisions the signature rows close up to leave room for the revision table,
  // and the drafter's own fields take a band at the foot of the block.
  const extra = t.kop?.fields ?? [], band = Math.ceil(extra.length / 2) * 3.5, hist = t.history?.length ? t.history.slice(band ? -2 : -3) : null;
  const rh = band ? (28 - band) / (hist ? 7 : 4) : hist ? 4 : 7, small = band && hist ? 1.6 : 1.8;
  const first = band ? rh * 0.72 : hist ? 2.9 : 4.6;
  ["Peran", "Nama", "Tanggal", "Paraf"].forEach((s, i) => p.text(x + [81.2, 101.2, 139.2, 159.2][i], y + first, s, { h: small, b: true }));
  for (const dy of [rh, 2 * rh, 3 * rh]) hz(dy, 80);
  for (const dx of [100, 138, 158]) v(dx, 0, 4 * rh);
  if (hist) {
    const top = 4 * rh, row = band ? rh : 3;
    for (let k = 0; k <= hist.length; k++) hz(top + k * row, 80);
    for (const dx of [89, 108, 157]) v(dx, top, 28 - band);
    [["Rev", "Tanggal", "Keterangan", "Oleh"], ...hist].forEach((r, i) => r.forEach((s, j) => p.text(x + [81.2, 90, 109, 158][j], y + top + (band ? row * 0.75 : 2.3) + i * row, s, { h: 1.5, b: !i, w: [7, 17, 47, 21][j] })));
  }
  const { meta: m } = t, who = t.kop;
  ([["Dibuat", m.prepared, m.prepared ? t.date : ""], ["Diperiksa", who?.checked.name || m.checked, dateText(who?.checked.date ?? "")], ["Disetujui", who?.approved.name || m.approved, dateText(who?.approved.date ?? "")]] as const).forEach(([a, b, c], i) => { const at = y + rh * (i + 1) + first; p.text(x + 81.2, at, a, { h: small }); p.text(x + 101.2, at, b, { h: small, w: 35 }); p.text(x + 139.2, at, c, { h: small, w: 17.5 }); });
  if (band) {
    hz(28 - band, 80);
    extra.forEach((f, i) => p.text(x + 81.2 + (i % 2) * 50, y + 28 - band + Math.floor(i / 2) * 3.5 + 2.5, [f.label, f.value].filter(Boolean).join(": "), { h: 1.6, w: 48 }));
  }
  v(118, 28, 37); v(142, 28, 37); v(164, 28, 37); v(130, 37, h); v(146, 37, h); v(164, 37, h);
  cell(80, 28, 38, "Status", m.status); cell(118, 28, 24, "Tanggal terbit", t.date); cell(142, 28, 22, "Skala", t.scale); cell(164, 28, 16, "Ukuran", paper);
  cell(80, 37, 50, "Nomor gambar", t.no, 3.5, true); cell(130, 37, 16, "Revisi", m.rev || "0"); cell(146, 37, 18, "Lembar", t.sheet ? `${t.sheet} / ${t.sheets}` : "-", t.sheets > 99 ? 1.9 : 2.5); cell(164, 37, 16, "Bahasa", "id");
}

/** Lines that part the drawing from its strip and its tables. */
export function panes(p: Pen, bottom: number, beside = true) {
  if (p.view.scale !== 1) p.view = { ...p.view, pane: { x0: FRAME.x0, y0: FRAME.y0, x1: beside ? STRIP_X - 4 : FRAME.x1, y1: bottom } };
  const from = p.ents.length;
  if (beside) p.line("KOP", [STRIP_X - 4, FRAME.y0], [STRIP_X - 4, TITLE.y]);
  if (bottom < TITLE.y) p.line("KOP", [FRAME.x0, bottom], [beside ? STRIP_X - 4 : FRAME.x1, bottom]);
  p.line("KOP", [FRAME.x0, TITLE.y], [bottom < TITLE.y ? FRAME.x0 : TITLE.x, TITLE.y]);
  for (const e of p.ents.slice(from)) if (e.k === "line") e.divider = true;
}

export const ROW = 4;
type Table = Pick<SheetTable, "title" | "head" | "widths" | "rows">;
/** A cell that does not fit its column takes more lines, and its row grows with it: nothing in a table is cut. */
const cells = (t: Table, r: string[], w: number, head: boolean) => r.map((c, j) => wrapCell(c, t.widths[j] * w - 1.6, MIN_TEXT, head));
const LINE = 2.7;
export const rowHeight = (t: Table, r: string[], w: number, row: number = ROW, head = false) => row + (Math.max(1, ...cells(t, r, w, head).map((l) => l.length)) - 1) * LINE;
/** From the top of the title to the foot of the table. */
export const tableH = (t: Table, w: number, row: number = ROW) => 4.6 + rowHeight(t, t.head, w, row, true) + t.rows.reduce((a, r) => a + rowHeight(t, r, w, row), 0);
export function table(p: Pen, x: number, y: number, w: number, t: Table, row: number = ROW): number {
  const cols = t.widths.map((_, i) => x + t.widths.slice(0, i).reduce((a, b) => a + b, 0) * w), top = y + 4.6;
  const rows = [t.head, ...t.rows], tops = [top];
  rows.forEach((r, i) => tops.push(tops[i] + rowHeight(t, r, w, row, !i)));
  const end = tops[rows.length];
  p.text(x, y + 2.8, t.title.toUpperCase(), { h: 2.2, b: true });
  p.box("KOP", x, top, w, end - top);
  p.line("KOP", [x, tops[1]], [x + w, tops[1]]);
  for (let i = 2; i < rows.length; i++) p.line("KOP_TIPIS", [x, tops[i]], [x + w, tops[i]]);
  for (const c of cols.slice(1)) p.line("KOP_TIPIS", [c, top], [c, end]);
  rows.forEach((r, i) => cells(t, r, w, !i).forEach((lines, j) => lines.forEach((l, n) => p.text(cols[j] + 0.8, tops[i] + row / 2 + 0.8 + n * LINE, l, { h: 1.8, b: !i }))));
  return end;
}

export const sheetScale = (box: Parameters<typeof fitScale>[0], area: { w: number; h: number }) => fitScale(box, { w: area.w * K, h: area.h * K }) * K;
/** A scale somebody chose, as the drawing needs it: the next standard one of the printed sheet. */
export const upScale = (s: number) => (SCALES.find((v) => v * K >= s - 0.01) ?? Math.ceil(s / K / 10000) * 10000) * K;
/** The finest standard scale of the printed sheet that is no larger than `s`. */
export const downScale = (s: number) => ([...SCALES].reverse().find((v) => v * K <= s + 0.01) ?? SCALES[0]) * K;
/** A composed scale as it is written, before the sheet is enlarged to its paper. */
export const saidScale = (s: number) => String(Math.round(s * 100) / 100).replace(".", ",");

export const heading = (p: Pen, y: number, t: string): number => { p.text(STRIP_X, y + 2.2, t.toUpperCase(), { h: 2.2, b: true }); return y + 6; };
export function notes(p: Pen, y: number, title: string, list: string[]): number {
  if (!list.length) return y;
  y = heading(p, y, title);
  list.forEach((n, i) => { p.text(STRIP_X, y + 1.4, `${i + 1}.`); y = p.lines(STRIP_X + 5, y + 1.4, 96, n) - 0.4; });
  return y + 3;
}

export type Sign = { l: Layer; as?: "line" | "box" | "dot" | "ring" | "cross" | "tick"; fill?: string; t: string };
/** One sample per kind of line on this sheet. */
export function legend(p: Pen, y: number, signs: Sign[]): number {
  y = heading(p, y, "Keterangan");
  for (const s of signs) {
    const c = STRIP_X + 6, m = y + 1;
    if (s.as === "box" || s.as === "cross") { p.box(s.l, c - 5, m - 1.3, 10, 2.6, s.fill); if (s.as === "cross") p.line(s.l, [c - 5, m - 1.3], [c + 5, m + 1.3]), p.line(s.l, [c - 5, m + 1.3], [c + 5, m - 1.3]); }
    else if (s.as === "dot") p.box(s.l, c - 0.7, m - 0.7, 1.4, 1.4, "solid");
    else if (s.as === "ring") p.circle(s.l, c, m, 0.8, "#fff");
    else if (s.as === "tick") { p.line("REL", [c - 6, m], [c + 6, m]); p.line(s.l, [c, m - 1], [c, m + 1]); }
    else p.line(s.l, [c - 6, m], [c + 6, m]);
    y = p.lines(STRIP_X + 15, y + 1.8, 86, s.t) + 0.9;
  }
  return y + 2;
}

export function north(p: Pen, x: number, y: number, deg: number) {
  const a = (deg * Math.PI) / 180, at = (u: number, w: number): [number, number] => [x + u * Math.cos(a) - w * Math.sin(a), y + u * Math.sin(a) + w * Math.cos(a)];
  p.circle("KOP", x, y, 6);
  p.line("KOP", at(0, 6), at(0, -6));
  p.line("KOP", at(-2.2, 3), at(0, -6), at(2.2, 3));
  const [tx, ty] = at(0, -8.6);
  p.text(tx, ty + 1.2, "U", { h: 2.5, a: "m", b: true });
}

/** Still right when a copy is printed smaller, which "1:250" is not. */
export function scaleBar(p: Pen, x: number, y: number, scale: number) {
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((m) => (m * 1000) / scale >= 8) ?? 200, w = (step * 1000) / scale;
  for (let i = 0; i < 4; i++) { p.box("KOP_TIPIS", x + i * w, y, w, 1.4, i % 2 ? undefined : "solid"); }
  for (let i = 0; i <= 4; i += 2) p.text(x + i * w, y - 1, String(step * i).replace(".", ","), { a: "m" });
  p.text(x + 4 * w + textW("00", 1.8), y + 1.4, `m, skala 1:${saidScale(scale)}`);
}
export { fitText };
