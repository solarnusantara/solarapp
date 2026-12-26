// Where a plan stands on its sheet, and so at which scale. The set of drawings and the writing on the canvas both ask here.
import { planOf, type Plan } from "../drawings";
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { FRAME, STRIP_X, TITLE, tableH, usePaper } from "./frame";
import { paperOf } from "./paper";
import { planView, type PlanKind } from "./plan";
import type { SheetTable } from "../sheets";

/** Rows of a table that fit under the drawing; the rest moves to a sheet of its own. */
const MAX_TABLE_H = 130;

export function split(t: SheetTable): SheetTable[] {
  const room = Math.floor((MAX_TABLE_H - 9) / 4) - 1, full = 54;
  if (t.rows.length <= room) return [t];
  const out = [{ ...t, rows: t.rows.slice(0, room) }];
  for (let i = room; i < t.rows.length; i += full) out.push({ ...t, title: `${t.title}, lanjutan`, rows: t.rows.slice(i, i + full) });
  return out;
}

/** The room the table below leaves, and the view in it. A scale somebody chose holds as long as the drawing fits on the sheet. */
export function planFit(plan: Plan, kind: PlanKind, first: SheetTable | undefined, wish: number) {
  const bottom = Math.min(TITLE.y, FRAME.y1 - (first ? tableH(first) + 4 : 0));
  const chainRoom = kind === "layout" ? 20 : 8, area = { x: FRAME.x0 + chainRoom, y: FRAME.y0 + chainRoom, w: STRIP_X - 4 - FRAME.x0 - chainRoom - 15, h: bottom - FRAME.y0 - chainRoom - 20 };
  const own = planView(plan, kind, area);
  return { bottom, own, view: wish > own.scale ? planView(plan, kind, area, wish) : own };
}

/** The scale of the plan sheet PV-001, or null while there are no modules and so no sheet. */
export function layoutScale(design: StudioDesign, layout: SavedLayout | null): number | null {
  const paper = paperOf((layout as any)?.paper);
  // A4 is the A3 sheet made smaller, writing and all, so it has the same proportion.
  usePaper(paper === "A4" ? "A3" : paper);
  try {
    const plan = planOf(design, layout);
    if (!plan) return null;
    // One row for every block and one for the total; only the number of rows matters here.
    const table: SheetTable = { title: "", head: [], widths: [], notes: [], rows: Array.from({ length: plan.blocks.length + 1 }, () => []) };
    return planFit(plan, "layout", split(table)[0], Number((layout?.settings as any)?.sheetScales?.layout)).view.scale;
  } finally { usePaper("A3"); }
}
