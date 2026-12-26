// How writing, dimensions and tables look: their styles, and the grid of a table.
import { textW } from "../cad/pen";
import { blockOf } from "./items";
import type { DimMode, Obj, Pt, Tick, Unit, World } from "./model";

type Dim = Extract<Obj, { t: "dim" }>;
type Table = Extract<Obj, { t: "table" }>;

/** Letter height on paper, mm. `u` is how many mm of roof one mm of paper takes, which only lettering sized on the roof needs. */
export const textHeight = (o: { h: number; rh?: number; style?: string }, w: World, u: number): number => { const s = o.style ? w.drawStyles[o.style] : undefined; return s?.kind === "text" ? s.h : o.rh ? o.rh / u : o.h; };

export interface DimLook { h: number; dp: number | undefined; unit: Unit; tick: Tick }
/** What was set on the dimension itself, else its style, else millimetres without decimals and a slanted tick. */
export function dimLook(o: Dim, w: World): DimLook {
  const s = o.style ? w.drawStyles[o.style] : undefined, d = s?.kind === "dim" ? s : undefined, unit = o.unit ?? d?.unit ?? "mm";
  return { h: o.h ?? d?.h ?? 2.5, dp: o.dp ?? d?.dp ?? (unit === "m" ? 3 : undefined), unit, tick: o.tick ?? d?.tick ?? "miring" };
}
const comma = (v: number, dp: number) => v.toFixed(dp).replace(".", ",");
/** `value` is millimetres, or degrees for an angle. */
export function dimText(mode: DimMode, value: number, look: DimLook): string {
  if (mode === "angle") return `${look.dp === undefined || look.unit === "m" ? String(Math.round(value * 10) / 10).replace(".", ",") : comma(value, look.dp)}°`;
  const t = look.unit === "m" ? comma(value / 1000, look.dp ?? 3) : comma(value, look.dp ?? 0);
  return mode === "radius" ? `R ${t}` : t;
}

/** Rows of a table; one that lists symbols is counted from the drawing each time. */
export function tableRows(o: Table, w: World): string[][] {
  if (o.auto !== "attrs") return o.rows;
  const list = Object.values(w.drawObjects).filter((x): x is Extract<Obj, { t: "insert" }> => x.t === "insert" && !!x.attrs && Object.keys(x.attrs).length > 0);
  const tags = [...new Set(list.flatMap((x) => Object.keys(x.attrs!)))].sort((a, b) => a.localeCompare(b, "id"));
  const rows = new Map<string, { cells: string[]; n: number }>();
  for (const x of list) {
    const cells = [blockOf(w, x.block)?.name ?? "Simbol", ...tags.map((t) => x.attrs![t] ?? "")], key = JSON.stringify(cells), had = rows.get(key);
    if (had) had.n++; else rows.set(key, { cells, n: 1 });
  }
  const body = [...rows.values()].sort((a, b) => a.cells.join(" ").localeCompare(b.cells.join(" "), "id", { numeric: true })).map((r) => [...r.cells, String(r.n)]);
  return [["Simbol", ...tags, "Jumlah"], ...(body.length ? body : [["Belum ada simbol berisian", ...tags.map(() => ""), "0"]])];
}

export interface Grid { rows: string[][]; x: number[]; y: number[]; h: number }
/** Column edges from the longest cell of each, in mm of roof; `u` is roof mm for one mm of paper. */
export function tableGrid(o: Table, w: World, u: number): Grid {
  const rows = tableRows(o, w), cols = Math.max(1, ...rows.map((r) => r.length)), x = [o.at.x], y = [o.at.y];
  for (let c = 0; c < cols; c++) x.push(x[c] + (Math.max(o.h * 4, ...rows.map((r) => textW(r[c] ?? "", o.h))) + o.h) * u);
  for (let r = 0; r < rows.length; r++) y.push(y[r] + o.h * 2.2 * u);
  return { rows, x, y, h: o.h };
}
export const gridCorners = (g: Grid): Pt[] => [{ x: g.x[0], y: g.y[0] }, { x: g.x[g.x.length - 1], y: g.y[0] }, { x: g.x[g.x.length - 1], y: g.y[g.y.length - 1] }, { x: g.x[0], y: g.y[g.y.length - 1] }];
