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
/** Lettering smaller than `min` mm of the printed sheet. */
export const tooSmall = (ents: Ent[], min: number): string[] => ents.flatMap((e) => (e.k === "text" && e.h > 0 && e.h < min - 0.01 ? [`"${e.t}" is ${e.h.toFixed(2)} mm`] : []));
/** On a plan: no lettering, name tag or slope arrow on another. A tag may hold its own lettering and its own mark. */
export function collisions(ents: Ent[], measure: Measure, tol = 0.35): string[] {
  const span = (pts: Array<{ x: number; y: number }>) => ({ x0: Math.min(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), x1: Math.max(...pts.map((q) => q.x)), y1: Math.max(...pts.map((q) => q.y)) });
  const items = ents.flatMap((e) => {
    if (e.k === "text") return e.h ? [{ ...textBox(e, measure), kind: "text" }] : [];
    if (e.k !== "line") return [];
    if (e.l === "INVERTER" && e.close && e.fill) return [{ ...span(e.pts), t: "tag", kind: "tag" }];
    return e.l === "PV_BLOK" && e.pts.length === 3 ? [{ ...span(e.pts), t: "arrow head", kind: "arrow" }] : [];
  });
  return items.flatMap((a, i) => items.slice(i + 1).flatMap((b) => {
    // Two names on one line also need air between them, or they read as one.
    const gap = a.kind === "text" && b.kind === "text" && Math.abs(a.y1 - b.y1) < 0.5 ? -0.3 * Math.min(a.y1 - a.y0, b.y1 - b.y0) : tol;
    if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) <= gap || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) <= tol) return [];
    const [tag, other] = a.kind === "tag" ? [a, b] : [b, a], mid = { x: (other.x0 + other.x1) / 2, y: (other.y0 + other.y1) / 2 };
    if (tag.kind === "tag" && other.kind !== "arrow" && mid.x > tag.x0 && mid.x < tag.x1 && mid.y > tag.y0 && mid.y < tag.y1) return [];
    return [`"${a.t}" on "${b.t}" @${b.x0.toFixed(0)},${b.y0.toFixed(0)}`];
  }));
}
/** Texts struck through by a line of a table, a cell or a frame. Lettering on a mask of its own hides the line under it. */
export function crossed(ents: Ent[], measure: Measure, tol = 0.25): string[] {
  const rules = ents.flatMap((e) => (e.k === "line" && (e.l === "KOP" || e.l === "KOP_TIPIS" || e.l === "BINGKAI") ? (e.close ? [...e.pts, e.pts[0]] : e.pts).slice(1).map((b, i) => [e.pts[i], b] as const) : []))
    .filter(([a, b]) => Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01);
  return ents.flatMap((e) => {
    if (e.k !== "text" || !e.h || e.clear) return [];
    const t = textBox(e, measure), hit = rules.some(([a, b]) => Math.max(a.x, b.x) > t.x0 + tol && Math.min(a.x, b.x) < t.x1 - tol && Math.max(a.y, b.y) > t.y0 + tol && Math.min(a.y, b.y) < t.y1 - tol);
    return hit ? [`line through "${t.t}" @${t.x0.toFixed(0)},${t.y0.toFixed(0)}`] : [];
  });
}
