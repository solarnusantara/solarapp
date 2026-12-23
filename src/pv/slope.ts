// The canvas is a map: a module lying on a slope is shorter there than its datasheet says.
import type { FieldSegment } from "../PVLayout";
import { spin, type TurnedBox } from "./turned";

export type OnSlope = Pick<FieldSegment, "tilt" | "azimuth" | "rotation" | "slopeNorth">;
const RAD = Math.PI / 180;

/**
 * How long a side of a module looks on the map: `x` along its row, `y` across it, 1 = full size.
 * Segments filled before `slopeNorth` existed, and ground tables, are drawn at full size and stay that way.
 */
export function planScale(s: OnSlope): { x: number; y: number } {
  if (s.slopeNorth === undefined || s.slopeNorth === null || !(s.tilt > 0)) return { x: 1, y: 1 };
  // Beyond 80 degrees it is a wall, and a module on it would have no depth on the map at all.
  const c = Math.cos(Math.min(80, s.tilt) * RAD);
  // Angle between the way the slope runs and the side of the module across the row.
  const a = (s.azimuth + s.slopeNorth - (s.rotation ?? 0)) * RAD, k = (u: number, v: number) => Math.hypot(u * c, v);
  return { x: k(Math.sin(a), Math.cos(a)), y: k(Math.cos(a), Math.sin(a)) };
}

/** The same modules measured on the roof itself: their real size, and the real distances between them. */
export function onRoof<T extends TurnedBox>(panels: T[], seg: OnSlope): T[] {
  const f = planScale(seg), o = panels[0];
  if (!o || (f.x > 0.9999 && f.y > 0.9999)) return panels;
  return panels.map((p) => {
    const rot = p.rot ?? 0, w = p.w / f.x, h = p.h / f.y;
    const d = spin({ x: p.x + p.w / 2 - o.x, y: p.y + p.h / 2 - o.y }, -rot), at = spin({ x: d.x / f.x, y: d.y / f.y }, rot);
    return { ...p, w, h, x: o.x + at.x - w / 2, y: o.y + at.y - h / 2 };
  });
}
