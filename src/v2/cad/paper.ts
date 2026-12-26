// Sheet sizes. A3 is what the sheets are designed on; A2 and A1 give the drawings more room, A4 is A3 made smaller.
import { SCALES } from "../drawings";
import type { Ent, Pane, Pt, View } from "./pen";

export const PAPERS = { A4: { w: 297, h: 210 }, A3: { w: 420, h: 297 }, A2: { w: 594, h: 420 }, A1: { w: 841, h: 594 } } as const;
export type PaperName = keyof typeof PAPERS;
export const paperOf = (v: unknown): PaperName => (typeof v === "string" && v in PAPERS ? (v as PaperName) : "A3");
export const PAPER_NOTE: Record<PaperName, string> = { A4: "A4, lembar A3 diperkecil", A3: "A3", A2: "A2", A1: "A1" };

/** Lettering that states the scale of what it stands on, and a bare ratio as the title block and the drawing list hold it. */
const STATED = /(skala (?:kira-kira )?1:)([\d.]*\d(?:,\d+)?)/gi, BARE = /^(1:)([\d.]*\d(?:,\d+)?)$/;
const restate = (t: string, k: number, all: boolean) => {
  const to = (_: string, head: string, n: string) => { // Written with two decimals before the sheet was enlarged, so a standard scale is met again within a percent.
    const raw = Number(n.replace(/\./g, "").replace(",", ".")) / k, v = SCALES.find((s) => Math.abs(s - raw) < s * 0.01) ?? raw; return `${head}${v.toLocaleString("id-ID", { maximumFractionDigits: v < 20 ? 1 : 0 })}`; };
  return all ? t.replace(STATED, to).replace(BARE, to) : t.replace(STATED, to);
};

/** The same shapes `k` times as large, seen from the point `o`, which lands on `to`. Sizes written in dimensions stay the true ones; scales written change with the drawing.
 * `whole`: every sheet of the set is resized alike, so a list of the scales of other sheets changes too. */
export function resize(ents: Ent[], view: View, k: number, o: Pt, to: Pt = o, whole = false): { ents: Ent[]; view: View } {
  const X = (x: number) => to.x + (x - o.x) * k, Y = (y: number) => to.y + (y - o.y) * k, P = <T extends Pt>(p: T): T => ({ ...p, x: X(p.x), y: Y(p.y) });
  const pane = <T extends { x0: number; y0: number; x1: number; y1: number }>(p: T): T => ({ ...p, x0: X(p.x0), y0: Y(p.y0), x1: X(p.x1), y1: Y(p.y1) });
  const out = ents.map((e): Ent => {
    if (e.k === "line") return { ...e, pts: e.pts.map(P), ...(e.raw && { raw: { ...e.raw, pts: e.raw.pts.map(P) } }) };
    if (e.k === "area") return { ...e, rings: e.rings.map((r) => r.map(P)) };
    if (e.k === "circle") return { ...P(e), r: e.r * k };
    if (e.k === "image") return { ...P(e), w: e.w * k, h: e.h * k };
    return { ...P(e), h: e.h * k, ...(k !== 1 && { t: restate(e.t, k, whole) }), ...(e.dim && { dim: { ...e.dim, a: P(e.dim.a), b: P(e.dim.b), at: P(e.dim.at) } }) };
  });
  // Paper stays paper (scale 1, no window); a plan keeps showing the same roof.
  if (view.scale === 1 && !view.pane && !view.panes) return { ents: out, view };
  const moved = <T extends { scale: number; px: number; py: number }>(v: T): T => ({ ...v, scale: v.scale / k, px: X(v.px), py: Y(v.py) });
  return { ents: out, view: { ...moved(view), ...(view.pane && { pane: pane(view.pane) }), ...(view.panes && { panes: view.panes.map((p): Pane => pane(moved(p))) }) } };
}
