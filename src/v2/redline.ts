// Review comments drawn on the sheets, kept in the layout document so the whole team sees them.
import { isNum } from "./format";

/** Millimetres of paper: a point, or a box with a revision cloud around it. */
export type Area = [number, number] | [number, number, number, number];
/** A sketch in progress travels as its box followed by the points of the stroke. */
export interface Redline {
  sheet: string; area: Area; text: string; by: string; at: string;
  /** A freehand stroke, x, y, x, y, in the millimetres of `area`. */ ink?: number[];
  /** Files stored with the project. */ photos?: string[];
  /** Lettering, a leader, a dimension or a stamp on the sheet; `text` is what it says, `stamp` the word of a stamp. */ shape?: Shape;
  outcome?: "done" | "rejected"; answer?: string; answeredBy?: string; answeredAt?: string;
  /** The issued revision whose sheet was marked; empty on the working drawing. */
  issue?: string; rev?: string;
  assignee?: string; /** yyyy-mm-dd */ due?: string;
  replies?: Note[];
  /** What happened to it, oldest first; `text` says what. */
  log?: Note[];
  /** Hidden from the drawings, never thrown away. */
  deleted?: { by: string; at: string };
}
export const SHAPES = ["text", "arrow", "dim", "stamp"] as const;
/** Points as clicked, x, y, in the millimetres of `area`: a leader from its tip, a dimension with the place of its line last. */
export interface Shape { k: (typeof SHAPES)[number]; pts: number[]; stamp?: string }
export interface Note { by: string; at: string; text: string }
export const isOpen = (r: Redline) => !r.outcome && !r.deleted;
export type Redlines = Record<string, Redline>;
export const OUTCOME: Record<NonNullable<Redline["outcome"]>, string> = { done: "Diikuti", rejected: "Tidak diikuti" };
export const MAX_TEXT = 1000;
export const MAX_PHOTOS = 6;
const MAX_INK = 800;
/** A stroke as drawn, thinned to what a hand can mean, with its box in front. */
export function sketchOf(points: Array<[number, number]>, paper: { w: number; h: number }): number[] | null {
  const r = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10, kept: Array<[number, number]> = [];
  for (const [x, y] of points) { const p: [number, number] = [r(x, paper.w), r(y, paper.h)], last = kept[kept.length - 1]; if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1.2) kept.push(p); }
  if (kept.length < 3) return null;
  const step = Math.max(1, Math.ceil(kept.length / (MAX_INK / 2))), line = kept.filter((_, i) => i % step === 0 || i === kept.length - 1);
  const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), ...line.flat()];
}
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
const notes = (v: unknown): Note[] => (Array.isArray(v) ? v.flatMap((n: any) => (n && str(n.text, MAX_TEXT) ? [{ by: str(n.by, 120), at: str(n.at, 40), text: str(n.text, MAX_TEXT) }] : [])) : []);
function extras(r: any): Partial<Redline> {
  const out: Partial<Redline> = {}, replies = notes(r.replies), log = notes(r.log);
  if (str(r.issue, 60)) { out.issue = str(r.issue, 60); out.rev = str(r.rev, 8); }
  if (str(r.assignee, 120)) out.assignee = str(r.assignee, 120);
  if (/^\d{4}-\d{2}-\d{2}$/.test(r.due)) out.due = r.due;
  if (replies.length) out.replies = replies;
  if (Array.isArray(r.ink) && r.ink.length >= 4 && r.ink.length % 2 === 0 && r.ink.every(isNum)) out.ink = r.ink.slice(0, MAX_INK + 2);
  const photos = Array.isArray(r.photos) ? r.photos.filter((p: unknown) => typeof p === "string" && /^[\w.-]{1,80}$/.test(p)).slice(0, MAX_PHOTOS) : [];
  if (photos.length) out.photos = photos;
  if (log.length) out.log = log;
  const sh = r.shape;
  if (sh && SHAPES.includes(sh.k) && Array.isArray(sh.pts) && sh.pts.length >= { text: 2, stamp: 2, arrow: 4, dim: 6 }[sh.k as Shape["k"]] && sh.pts.length <= 40 && sh.pts.length % 2 === 0 && sh.pts.every(isNum))
    out.shape = { k: sh.k, pts: sh.pts, ...(str(sh.stamp, 40) && { stamp: str(sh.stamp, 40) }) };
  if (r.deleted) out.deleted = { by: str(r.deleted.by, 120), at: str(r.deleted.at, 40) };
  return out;
}
/** The stored value is shared, so only complete comments reach the screen. */
export function redlinesOf(raw: unknown): Redlines {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([id, r]: [string, any]) => {
    if (!r || typeof r.sheet !== "string" || !str(r.text, MAX_TEXT) || !Array.isArray(r.area) || ![2, 4].includes(r.area.length) || !r.area.every(isNum)) return [];
    const outcome = r.outcome === "done" || r.outcome === "rejected" ? r.outcome : undefined;
    return [[id, { sheet: r.sheet, area: r.area, text: str(r.text, MAX_TEXT), by: str(r.by, 120), at: str(r.at, 40), ...extras(r), ...(outcome && { outcome, answer: str(r.answer, MAX_TEXT), answeredBy: str(r.answeredBy, 120), answeredAt: str(r.answeredAt, 40) }) } as Redline]];
  }));
}

export interface Numbered extends Redline { id: string; n: number }
/** Oldest first. A number stays with its comment while others are answered. */
export const numbered = (all: Redlines): Numbered[] =>
  Object.entries(all).sort(([a, x], [b, y]) => x.at.localeCompare(y.at) || a.localeCompare(b)).map(([id, r], i) => ({ ...r, id, n: i + 1 }));
