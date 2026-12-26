// Review comments drawn on the sheets, kept in the layout document so the whole team sees them.
import { isNum } from "./format";

/** Millimetres of paper: a point, or a box with a revision cloud around it. */
export type Area = [number, number] | [number, number, number, number];
export interface Redline {
  sheet: string; area: Area; text: string; by: string; at: string;
  outcome?: "done" | "rejected"; answer?: string; answeredBy?: string; answeredAt?: string;
}
export type Redlines = Record<string, Redline>;
export const OUTCOME: Record<NonNullable<Redline["outcome"]>, string> = { done: "Diikuti", rejected: "Tidak diikuti" };
export const MAX_TEXT = 1000;
/** Below this many millimetres a drag is a click with an unsteady hand. */
const MIN_CLOUD = 4;

export function areaOf(from: [number, number], to: [number, number], paper: { w: number; h: number }): Area {
  const x = (v: number) => Math.round(Math.min(paper.w, Math.max(0, v)) * 10) / 10, y = (v: number) => Math.round(Math.min(paper.h, Math.max(0, v)) * 10) / 10;
  const [ax, ay, bx, by] = [x(from[0]), y(from[1]), x(to[0]), y(to[1])];
  return Math.abs(ax - bx) < MIN_CLOUD && Math.abs(ay - by) < MIN_CLOUD ? [ax, ay] : [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

/** A revision cloud: arcs bulging outwards along a box. */
export function cloudPath([x0, y0, x1, y1]: [number, number, number, number], arc = 6): string {
  const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], f = (v: number) => Math.round(v * 100) / 100;
  let d = `M${x0} ${y0}`;
  for (let side = 0; side < 4; side++) {
    const [[ax, ay], [bx, by]] = [c[side], c[side + 1]], len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / arc)), r = f((len / n) * 0.55);
    for (let i = 1; i <= n; i++) d += `A${r} ${r} 0 0 1 ${f(ax + ((bx - ax) * i) / n)} ${f(ay + ((by - ay) * i) / n)}`;
  }
  return `${d}Z`;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
/** The stored value is shared, so only complete comments reach the screen. */
export function redlinesOf(raw: unknown): Redlines {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([id, r]: [string, any]) => {
    if (!r || typeof r.sheet !== "string" || !str(r.text, MAX_TEXT) || !Array.isArray(r.area) || ![2, 4].includes(r.area.length) || !r.area.every(isNum)) return [];
    const outcome = r.outcome === "done" || r.outcome === "rejected" ? r.outcome : undefined;
    return [[id, { sheet: r.sheet, area: r.area, text: str(r.text, MAX_TEXT), by: str(r.by, 120), at: str(r.at, 40), ...(outcome && { outcome, answer: str(r.answer, MAX_TEXT), answeredBy: str(r.answeredBy, 120), answeredAt: str(r.answeredAt, 40) }) } as Redline]];
  }));
}

export interface Numbered extends Redline { id: string; n: number }
/** Oldest first. A number stays with its comment while others are answered. */
export const numbered = (all: Redlines): Numbered[] =>
  Object.entries(all).sort(([a, x], [b, y]) => x.at.localeCompare(y.at) || a.localeCompare(b)).map(([id, r], i) => ({ ...r, id, n: i + 1 }));
