// How the cable runs through a string (pattern, start, direction) and how strings are numbered. Neither changes
// which modules a string has. A project without these keeps the order and the numbers it always had.
import { levelled, type TurnedBox } from "../pv/turned";

export type Pattern = "snake" | "leapfrog";
export type Start = "tl" | "tr" | "bl" | "br";
export interface StringRoute { pattern: Pattern; start: Start; along: "row" | "col" }
export type NumberOrder = "susunan" | "mppt" | "kiri" | "atas";
export interface Numbering { format: string; order: NumberOrder }
export interface StringOpts { route: StringRoute | null; naming: Numbering | null }

export const DEFAULT_FORMAT = "{i}.{ss}";
export const DEFAULT_ROUTE: StringRoute = { pattern: "snake", start: "tl", along: "row" };
export const FORMATS = ["{i}.{ss}", "INV{i}-S{ss}", "{i}.{m}.{p}", "S{nnn}"];
export const STARTS: Record<Start, string> = { tl: "Kiri atas", tr: "Kanan atas", bl: "Kiri bawah", br: "Kanan bawah" };
export const ORDERS: Record<NumberOrder, string> = { susunan: "Seperti susunan string", mppt: "Per MPPT", kiri: "Kiri ke kanan", atas: "Atas ke bawah" };

export function stringOptsOf(layout: unknown): StringOpts {
  const r = (layout as any)?.stringRoute, n = (layout as any)?.stringNumbering;
  return {
    route: r && (r.pattern === "snake" || r.pattern === "leapfrog") && Object.prototype.hasOwnProperty.call(STARTS, r.start) ? { pattern: r.pattern, start: r.start, along: r.along === "col" ? "col" : "row" } : null,
    naming: n && typeof n.format === "string" && !formatProblem(n.format) ? { format: n.format, order: Object.prototype.hasOwnProperty.call(ORDERS, n.order) ? n.order : "susunan" } : null,
  };
}

export interface Numbers { /** Inverter, from 1. */ i: number; /** MPPT. */ m: number; /** Place on that MPPT. */ p: number; /** String of the inverter. */ s: number; /** String of the whole plant. */ n: number }
const TOKEN = /\{(i+|m+|p+|s+|n+)\}/g;
export const stringName = (format: string, v: Numbers): string => format.replace(TOKEN, (_, t: string) => String(v[t[0] as keyof Numbers]).padStart(t.length, "0"));
/** Why a format cannot be used, or null. Two strings must never get the same number. */
export function formatProblem(format: string): string | null {
  const text = format.replace(TOKEN, "");
  if (format.length > 24 || !/^[A-Za-z0-9 ._/-]*$/.test(text)) return "Pakai huruf, angka, spasi, titik, garis dan kurung kurawal saja, paling banyak 24.";
  const has = (t: string) => new RegExp(`\\{${t}+\\}`).test(format);
  if (has("n") || (has("i") && (has("s") || (has("m") && has("p"))))) return null;
  return "Nomor akan kembar. Pakai {n}, atau {i} dengan {s}, atau {i} dengan {m} dan {p}.";
}

type Boxes = Array<TurnedBox & { block: number; part?: number }>;
/** The modules of one string in the order the cable visits them, plus end first. */
export function arrange(modules: Boxes, at: number[], route: StringRoute): number[] {
  const of = (i: number) => `${modules[i].block}/${modules[i].part ?? 0}`, blocks = [...new Set(at.map(of))], col = route.along === "col";
  const bottom = route.start[0] === "b", right = route.start[1] === "r";
  return blocks.flatMap((b) => {
    // Across the rows is `v`, along a row is `u`.
    const flat = at.filter((i) => of(i) === b).map((i) => {
      const q = levelled(modules[i]), x = q.x + q.w / 2, y = q.y + q.h / 2;
      return col ? { i, u: y, v: x, size: q.w } : { i, u: x, v: y, size: q.h };
    }).sort((a, z) => a.v - z.v || a.u - z.u);
    const rows: (typeof flat)[] = [];
    for (const m of flat) { const row = rows.at(-1); if (row && m.v - row[0].v < m.size / 2) row.push(m); else rows.push([m]); }
    if (col ? right : bottom) rows.reverse();
    const back = col ? bottom : right;
    return rows.flatMap((r, k) => {
      r.sort((a, z) => a.u - z.u);
      if (back !== (route.pattern === "snake" && k % 2 === 1)) r.reverse();
      // Leapfrog: every other module on the way out, the ones skipped on the way back, so both ends stay together.
      const line = route.pattern === "leapfrog" ? [...r.filter((_, j) => j % 2 === 0), ...r.filter((_, j) => j % 2 === 1).reverse()] : r;
      return line.map((m) => m.i);
    });
  });
}

export const numberingNote = (o: StringOpts | undefined): string => {
  const format = o?.naming?.format ?? DEFAULT_FORMAT;
  const example = stringName(format, { i: 1, m: 1, p: 2, s: 2, n: 2 });
  return `Nomor ${example} berarti ${/\{i+\}/.test(format) ? "inverter 1, string 2" : "string kedua"}. Warna latar modul membedakan inverter.`;
};
export const routeNote = (o: StringOpts | undefined): string => {
  const r = o?.route;
  if (!r) return "Urutan string adalah usulan dari letak modul, disusun baris demi baris.";
  return `Jalur dalam string: ${r.pattern === "snake" ? "berkelok" : "lompat satu (leapfrog)"}, per ${r.along === "row" ? "baris" : "kolom"}, ujung plus mulai ${STARTS[r.start].toLowerCase()}.`;
};

/** The largest letter height from `big` down to `small` at which no two centred labels cover each other. */
export function nameSize(names: Array<{ x: number; y: number; t: string }>, big: number, small: number): number {
  const clash = (h: number) => names.some((a, i) => names.slice(i + 1).some((b) => Math.abs(a.x - b.x) < ((a.t.length + b.t.length) * 0.6 * h) / 2 && Math.abs(a.y - b.y) < h));
  let h = big;
  while (h > small && clash(h)) h = Math.max(small, h * 0.85);
  return h;
}
