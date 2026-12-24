// Which edge of a roof the rows should follow so that the most modules fit.
import type { FieldSegment, Panel } from "../PVLayout";
import { apart, faces, lineOf } from "../pv/turned";
import type { Pt } from "./draft";

/** An edge shorter than this part of the longest one is a corner cut or a notch, not a side to line rows up with. */
const SIDE = 0.25;
export interface Rows { rotation: number; azimuth: number }

/** Rows along a line, facing across it on the side nearest to the azimuth so far. */
export function rowsAlong(rotation: number, azimuth: number, north: number): Rows {
  const [a, b] = faces(rotation, north);
  return { rotation, azimuth: Number((apart(a, azimuth) <= apart(b, azimuth) ? a : b).toFixed(1)) % 360 };
}

/**
 * The segment filled as it is, or along the edge that holds more modules. Only edges the rows already roughly follow
 * are tried (within 45 degrees): a row must never end up facing another side of the roof just because more fits there.
 */
export function bestRows(seg: FieldSegment, north: number, fill: (s: FieldSegment) => Panel[]): { segment: FieldSegment; before: number } {
  const p = seg.polygon, edges = p.map((a, i) => { const b = p[(i + 1) % p.length]; return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) }; });
  const least = Math.max(...edges.map((e) => e.length)) * SIDE;
  let best: FieldSegment = { ...seg, panels: fill(seg) };
  const before = best.panels.length, tried = new Set([(seg.rotation ?? 0).toFixed(3)]);
  // Longest first, so of two edges that hold as many the longer one is followed.
  for (const e of edges.filter((x) => x.length >= least).sort((x, y) => y.length - x.length)) {
    const rows = rowsAlong(lineOf(e.a as Pt, e.b as Pt), seg.azimuth, north), key = rows.rotation.toFixed(3);
    if (tried.has(key) || apart(rows.azimuth, seg.azimuth) > 45) continue;
    tried.add(key);
    const turned: FieldSegment = { ...seg, rotation: rows.rotation || undefined, azimuth: rows.azimuth }, panels = fill(turned);
    if (panels.length > best.panels.length) best = { ...turned, panels };
  }
  return { segment: best, before };
}
