// How big writing is against the roof. With modules on it the plan sheet has a scale and the canvas uses that one
// (cad/planFit.ts); before that there is no sheet, and this stands in from the size of what is drawn.
import { fitScale } from "../drawings";
import { PAPERS, type PaperName } from "../cad/paper";
import { tableH } from "../cad/frame";
import { extentOf } from "./emit";
import type { Pt, World } from "./model";

export interface SheetWish { paper?: PaperName; /** A scale somebody chose for the plan sheet. */ scale?: number }

export function sheetScale(w: World, wish: SheetWish = {}): number {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (p: Pt) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
  const box = (b: { x: number; y: number; w: number; h: number }) => { see(b); see({ x: b.x + b.w, y: b.y + b.h }); };
  for (const s of w.segments) s.polygon.forEach(see);
  for (const b of [...w.obstacles, ...w.walkways]) box(b);
  const drawing = extentOf(w);
  if (drawing) box(drawing);
  if (!(x1 > x0 || y1 > y0)) return wish.scale ?? 100;
  // The room PV-001 leaves for the plan: inside the frame, above the table of blocks, left of the legend.
  const paper = PAPERS[wish.paper ?? "A3"] ?? PAPERS.A3, blocks = w.segments.filter((s) => s.panels?.length).length;
  const table = tableH({ title: "", head: [], widths: [], notes: [], rows: Array.from({ length: Math.min(blocks + 1, 54) }, () => []) });
  const bottom = Math.min(paper.h - 56, paper.h - 10 - (blocks ? table + 4 : 0));
  const own = fitScale({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, { w: paper.w - 116 - 4 - 20 - 20 - 15, h: Math.max(20, bottom - 10 - 20 - 20) });
  return Math.max(own, wish.scale ?? 0);
}
