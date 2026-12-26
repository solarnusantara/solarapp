// What must hold on every sheet, whatever the project: no lettering over lettering, and nothing off the paper.
// Used by the tests; the measure is the real advance width of the drawing font.
import type { Ent } from "./pen";

export type Measure = (t: string, h: number, bold?: boolean) => number;
export interface TextBox { t: string; x0: number; y0: number; x1: number; y1: number }
/** Capitals and digits above the baseline; descenders are not counted, so lines set close do not report each other. */
export function textBox(e: Extract<Ent, { k: "text" }>, measure: Measure): TextBox {
  const w = measure(e.t, e.h, e.b), back = e.a === "m" ? w / 2 : e.a === "e" ? w : 0, a = ((e.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-back, -e.h], [w - back, -e.h], [w - back, 0], [-back, 0]].map(([u, v]) => [e.x + u * c - v * s, e.y + u * s + v * c]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { t: e.t, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
export const boxesOf = (ents: Ent[], measure: Measure): TextBox[] => ents.flatMap((e) => (e.k === "text" && e.h > 0 ? [textBox(e, measure)] : []));
/** Pairs of texts that lie on each other by more than `tol` mm both ways. */
export function overlaps(ents: Ent[], measure: Measure, tol = 0.35): string[] {
  const all = boxesOf(ents, measure).sort((a, b) => a.x0 - b.x0), out: string[] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length && all[j].x0 < all[i].x1 - tol; j++) {
    const a = all[i], b = all[j], w = Math.min(a.x1, b.x1) - b.x0, h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (w > tol && h > tol) out.push(`"${a.t}" x "${b.t}" @${b.x0.toFixed(0)},${b.y0.toFixed(0)}`);
  }
  return out;
}
/** Texts that reach outside the 0,7 mm frame (20 mm on the left, 10 mm elsewhere; A4 is A3 reduced). Grid letters stand outside it. */
export function outside(ents: Ent[], measure: Measure, page: { w: number; h: number }): string[] {
  const k = Math.min(1, page.w / 420), x0 = 20 * k, m = 10 * k;
  return boxesOf(ents, measure).filter((b) => b.t.length > 2 && (b.x0 < x0 - 0.3 || b.y0 < m - 0.3 || b.x1 > page.w - m + 0.3 || b.y1 > page.h - m + 0.3)).map((b) => `"${b.t}" @${b.x0.toFixed(0)},${b.y0.toFixed(0)} to ${b.x1.toFixed(0)},${b.y1.toFixed(0)}`);
}
