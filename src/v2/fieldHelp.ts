// Two helpers for the layout: the free distance between tilted rows that the sun asks for, and walkways across a big field.
import { sunAt } from "./shading";
import { hasAisles } from "../pv/aisles";
import type { Walkway } from "../PVLayout";

const RAD = Math.PI / 180;
/**
 * Free ground distance behind a tilted row so that it casts no shade on the next one between `from` and `to`
 * o'clock solar time, on 21 June and 21 December. `riseM` is how far its top stands above its foot.
 */
export function rowGapM(lat: number, azimuth: number, riseM: number, from: number, to: number): number {
  let need = 0;
  for (const day of [172, 355]) for (let hour = from; hour <= to + 1e-9; hour += 0.25) {
    const s = sunAt(lat, day, hour);
    if (s.cosZenith > 0) need = Math.max(need, (riseM * Math.cos((s.azimuth - azimuth) * RAD) * Math.sqrt(1 - s.cosZenith ** 2)) / s.cosZenith);
  }
  return need;
}

/** A field longer than this without a walkway is pointed out. Only a reason to ask, not a rule. */
export const BIG_FIELD_MM = 20000;
type P = { x: number; y: number; w: number; h: number; rot?: number };
export interface Field { x: number; y: number; w: number; h: number }
/** The box around the modules of each segment that is big and crossed by no walkway. Turned rows are reported apart. */
export function bigFields(segments: Array<{ panels: P[]; visible?: boolean; colSpacing?: number; blockXMm?: number; blockYMm?: number; aisleXMm?: number; aisleYMm?: number; rotation?: number }>, walkways: Array<Field & { visible?: boolean }>): { open: Field[]; turned: number } {
  const open: Field[] = [];
  let turned = 0;
  for (const s of segments) {
    if (s.visible === false || !s.panels.length || s.colSpacing || hasAisles(s)) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of s.panels) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.w); y1 = Math.max(y1, p.y + p.h); }
    const f = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (Math.max(f.w, f.h) <= BIG_FIELD_MM || walkways.some((w) => w.x < x1 && w.x + w.w > x0 && w.y < y1 && w.y + w.h > y0)) continue;
    if (s.rotation) turned++; else open.push(f);
  }
  return { open, turned };
}
/** Strips of `widthMm` so that no block between them is longer than `everyMm`, in both directions. */
export function walkwaysFor(fields: Field[], widthMm: number, everyMm: number, start = 1): Walkway[] {
  const out: Walkway[] = [];
  const add = (r: Field) => out.push({ id: `w-auto-${Date.now()}-${out.length}`, ...r, label: `Jalur jalan ${start + out.length}` });
  if (!(widthMm > 0) || !(everyMm >= 1000)) return out;
  for (const f of fields) {
    // As many strips as needed, spread evenly, so the last block is not a sliver.
    const cuts = (len: number) => { const n = Math.ceil(len / everyMm - 1e-9) - 1; return Array.from({ length: Math.max(0, n) }, (_, i) => Math.round(((i + 1) * len) / (n + 1) - widthMm / 2)); };
    for (const c of cuts(f.w)) add({ x: f.x + c, y: f.y, w: widthMm, h: f.h });
    for (const c of cuts(f.h)) add({ x: f.x, y: f.y + c, w: f.w, h: widthMm });
  }
  return out;
}
