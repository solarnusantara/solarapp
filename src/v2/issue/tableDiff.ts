// Two versions of a sheet of tables, compared row by row. Laid over each other their words only cover one another.
import type { Ent, Layer } from "../cad/pen";

export interface RowChange { table: string; was?: string; now?: string }
interface Row { table: string; cells: string[]; ents: Ent[]; box: [number, number, number, number] }
type Text = Extract<Ent, { k: "text" }>;

const RULES: ReadonlySet<Layer> = new Set(["KOP", "KOP_TIPIS"]);
const near = (a: number, b: number) => Math.abs(a - b) < 0.1;

/** A table is a box ruled across its whole width; a row is what is written between two of those rules. */
export function rowsOf(ents: Ent[]): Row[] {
  const texts = ents.filter((e): e is Text => e.k === "text" && !e.rot);
  const lines = ents.flatMap((e) => (e.k === "line" && RULES.has(e.l) ? [e] : []));
  return lines.flatMap((b) => {
    if (!b.close || b.pts.length !== 4) return [];
    const x0 = Math.min(...b.pts.map((p) => p.x)), x1 = Math.max(...b.pts.map((p) => p.x)), y0 = Math.min(...b.pts.map((p) => p.y)), y1 = Math.max(...b.pts.map((p) => p.y));
    const rules = lines.filter((l) => !l.close && l.pts.length === 2 && near(l.pts[0].y, l.pts[1].y) && near(l.pts[0].x, x0) && near(l.pts[1].x, x1) && l.pts[0].y > y0 && l.pts[0].y < y1).map((l) => l.pts[0].y).sort((p, q) => p - q);
    if (!rules.length) return [];
    const title = texts.find((t) => near(t.x, x0) && t.y <= y0 && t.y > y0 - 4)?.t ?? "Tabel", at = [y0, ...rules, y1];
    return at.slice(1).map((end, i): Row => {
      const inside = texts.filter((t) => t.x >= x0 - 0.1 && t.x <= x1 && t.y > at[i] && t.y <= end).sort((p, q) => p.x - q.x);
      return { table: title, cells: inside.map((t) => t.t), ents: inside, box: [x0, at[i], x1, end] };
    }).filter((r) => r.cells.some(Boolean));
  });
}

/** A running number in front changes on every row after an insertion, so it says nothing. */
const words = (r: Row) => (/^\d+$/.test(r.cells[0] ?? "") ? r.cells.slice(1) : r.cells);
const said = (r: Row) => r.cells.filter(Boolean).join(" | ");

/** Null when the sheet is not only tables and words, so it has to be laid over instead. */
export function diffTables(was: Ent[], now: Ent[]): { rows: RowChange[]; same: Ent[]; added: Ent[] } | null {
  const before = rowsOf(was), after = rowsOf(now);
  if (!before.length && !after.length) return null;
  const shape = (e: Ent) => JSON.stringify(e.k === "line" ? [e.l, e.pts] : e.k === "circle" ? [e.l, e.x, e.y, e.r] : e.k === "area" ? [e.l, e.rings] : [e.l, e.k]);
  const drawn = (list: Ent[]) => list.filter((e) => e.k !== "text" && !RULES.has(e.l)).map(shape).sort().join();
  if (drawn(was) !== drawn(now)) return null;
  const left = new Map<string, Row[]>();
  for (const r of before) { const k = `${r.table}|${words(r).join("|")}`; left.get(k)?.push(r) ?? left.set(k, [r]); }
  const fresh = after.filter((r) => !left.get(`${r.table}|${words(r).join("|")}`)?.pop()), gone = [...left.values()].flat();
  const rows: RowChange[] = fresh.map((r) => {
    const i = gone.findIndex((o) => o.table === r.table && words(o)[0] === words(r)[0]), old = i < 0 ? undefined : gone.splice(i, 1)[0];
    return { table: r.table, ...(old && { was: said(old) }), now: said(r) };
  });
  rows.push(...gone.map((r) => ({ table: r.table, was: said(r) })));
  // Words outside the tables.
  const loose = (list: Ent[], tables: Row[]) => { const inTable = new Set(tables.flatMap((r) => r.ents)); return list.filter((e): e is Text => e.k === "text" && !inTable.has(e)); };
  const old = loose(was, before).map((t) => t.t), extra = loose(now, after).filter((t) => { const i = old.indexOf(t.t); if (i < 0) return true; old.splice(i, 1); return false; });
  rows.push(...extra.map((t) => ({ table: "Di luar tabel", now: t.t })), ...old.map((t) => ({ table: "Di luar tabel", was: t })));
  const changed = new Set<Ent>([...fresh.flatMap((r) => r.ents), ...extra]);
  const boxes = fresh.map(({ box: [x0, y0, x1, y1] }): Ent => ({ k: "line", l: "REV_BARU", close: true, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }));
  return { rows, same: now.filter((e) => !changed.has(e)), added: [...changed, ...boxes] };
}
