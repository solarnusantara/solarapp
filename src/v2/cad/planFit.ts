// Where a plan stands on its sheet, and so at which scale. The set of drawings and the writing on the canvas both ask here.
import { planOf, type Plan } from "../drawings";
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { A3, FRAME, FULL_W, STRIP_X, TITLE, K, rowHeight, tableH, usePaper, useRoom, type Room } from "./frame";
import { areaOf, placeOf } from "./clientKop";
import { kopOf } from "./kop";
import { paperOf } from "./paper";
import { planView, type PlanKind } from "./plan";
import type { SheetTable } from "../sheets";

/** A table under a plan ends before the strip beside it. */
export const under = () => Math.min(202, STRIP_X - FRAME.x0 - 8);

/** Rows of a table that fit under the drawing; the rest moves to a sheet of its own. */
const MAX_TABLE_H = 130, MAX_PAGE_H = 225;

export function split(t: SheetTable, under: number, after: number): SheetTable[] {
  const out: SheetTable[] = [];
  for (let from = 0; from < t.rows.length || !out.length; ) {
    const part = { ...t, title: out.length ? `${t.title}, lanjutan` : t.title }, w = out.length ? after : under, room = out.length ? MAX_PAGE_H : MAX_TABLE_H;
    let h = tableH({ ...part, rows: [] }, w), to = from;
    while (to < t.rows.length && (to === from || h + rowHeight(t, t.rows[to], w) <= room)) h += rowHeight(t, t.rows[to++], w);
    out.push({ ...part, rows: t.rows.slice(from, to) });
    from = to;
  }
  return out;
}

/** The room the table below leaves, and the view in it. A scale somebody chose holds as long as the drawing fits on the sheet. */
export function planFit(plan: Plan, kind: PlanKind, first: SheetTable | undefined, wish: number) {
  const bottom = Math.min(TITLE.y, FRAME.y1 - (first ? tableH(first, under()) + 4 : 0));
  const chainRoom = kind === "layout" ? 20 : 8, area = { x: FRAME.x0 + chainRoom, y: FRAME.y0 + chainRoom, w: STRIP_X - 4 - FRAME.x0 - chainRoom - 10, h: bottom - FRAME.y0 - chainRoom - 20 };
  const own = planView(plan, kind, area);
  // A scale somebody chose is one of the printed sheet.
  return { bottom, own, view: wish * K > own.scale ? planView(plan, kind, area, wish * K) : own };
}

/** What a client's whole frame leaves free for the drawing, in mm of an A3 sheet; null under our own frame. */
export function roomOf(layout: SavedLayout | null): Room | null {
  const own = kopOf(layout).own;
  if (own?.mode !== "sheet") return null;
  const at = placeOf(own, A3, TITLE), a = areaOf(own);
  return { x: at.x + a.x * at.w, y: at.y + a.y * at.h, w: a.w * at.w, h: a.h * at.h };
}

/** The scale of the plan sheet PV-001, or null while there are no modules and so no sheet. */
export function layoutScale(design: StudioDesign, layout: SavedLayout | null): number | null {
  const paper = paperOf((layout as any)?.paper);
  usePaper(paper);
  useRoom(roomOf(layout));
  try {
    const plan = planOf(design, layout);
    if (!plan) return null;
    // One row for every block and one for the total; only the number of rows matters here.
    const table: SheetTable = { title: "", head: [], widths: [], notes: [], rows: Array.from({ length: plan.blocks.length + 1 }, () => []) };
    return planFit(plan, "layout", split(table, under(), FULL_W)[0], Number((layout?.settings as any)?.sheetScales?.layout)).view.scale / K;
  } finally { usePaper("A3"); useRoom(null); }
}
