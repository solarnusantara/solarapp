// Which side of a roof the rows should follow.
import type { FieldSegment, Panel } from "../PVLayout";
import { apart, asLine, faces, lineOf } from "../pv/turned";
import type { Pt } from "./draft";

/** An edge shorter than this part of the longest one is a corner cut or a notch, not a side to line rows up with. */
const SIDE = 0.25;
/** Rows that hold this part of the most possible are as good, so the direction of the roof decides. */
const NEARLY = 0.98;
export interface Rows { rotation: number; azimuth: number }

/** Rows along a line, facing across it on the side nearest to the azimuth so far. */
export function rowsAlong(rotation: number, azimuth: number, north: number): Rows {
  const [a, b] = faces(rotation, north);
  return { rotation, azimuth: Number((apart(a, azimuth) <= apart(b, azimuth) ? a : b).toFixed(1)) % 360 };
}

/**
 * The segment filled with rows square to a side of the roof. Every side counts, along or across the rows, turned so that
 * the rows keep facing the way they did (within 45 degrees). The longest side wins, because a long line on a picture
 * gives the direction of the roof best; another side only when it holds clearly more, and level rows only when no side does.
 */
export function bestRows(seg: FieldSegment, north: number, fill: (s: FieldSegment) => Panel[]): { segment: FieldSegment; before: number } {
  const p = seg.polygon, edges = p.map((a, i) => { const b = p[(i + 1) % p.length]; return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) }; });
  const least = Math.max(...edges.map((e) => e.length)) * SIDE, now: FieldSegment = { ...seg, panels: fill(seg) }, before = now.panels.length;
  const tried = new Set<string>(), found: FieldSegment[] = [];
  for (const e of edges.filter((x) => x.length >= least).sort((x, y) => y.length - x.length)) {
    const line = lineOf(e.a as Pt, e.b as Pt), rows = [line, asLine(line + 90)].map((r) => rowsAlong(r, seg.azimuth, north)).sort((x, y) => apart(x.azimuth, seg.azimuth) - apart(y.azimuth, seg.azimuth))[0];
    const key = rows.rotation.toFixed(3);
    if (tried.has(key)) continue;
    tried.add(key);
    if (Math.abs(rows.rotation - (seg.rotation ?? 0)) < 0.001) { found.push(now); continue; }
    const turned: FieldSegment = { ...seg, rotation: rows.rotation || undefined, azimuth: rows.azimuth };
    found.push({ ...turned, panels: fill(turned) });
  }
  const most = Math.max(before, ...found.map((s) => s.panels.length));
  return { segment: found.find((s) => s.panels.length >= most * NEARLY) ?? now, before };
}
