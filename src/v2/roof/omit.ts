// Modules that stay on the drawing but are switched off. They live apart from `panels`, so nothing that counts, strings,
// weighs or bills modules can see them; only the plan draws them, hatched.
import { overlap, spin, type TurnedBox } from "../../pv/turned";

interface Panel extends TurnedBox { id: number; segmentId?: string }
/** `at` is the first edge of the segment when the module was switched off, so it follows a segment that is moved or turned. */
export type OffModule = Panel & { at: [number, number, number, number] };
interface Segment { polygon: Array<{ x: number; y: number }>; panels: Panel[]; omitted?: OffModule[]; visible?: boolean }

const RAD = Math.PI / 180;
const edge = (s: Pick<Segment, "polygon">): OffModule["at"] => [s.polygon[0]?.x ?? 0, s.polygon[0]?.y ?? 0, s.polygon[1]?.x ?? 0, s.polygon[1]?.y ?? 0];

/** Where the switched-off modules are now. One that somebody has since put a module on no longer counts as off. */
export function offOf(s: Segment): OffModule[] {
  if (!Array.isArray(s.omitted) || !s.omitted.length) return [];
  const now = edge(s);
  const moved = s.omitted.filter((o) => Array.isArray(o.at) && [o.x, o.y, o.w, o.h].every(Number.isFinite)).map((o) => {
    const [ax, ay, bx, by] = o.at, [cx, cy, dx, dy] = now;
    // A reshaped edge is another edge: the module then stays where it was on the drawing.
    if (Math.abs(Math.hypot(bx - ax, by - ay) - Math.hypot(dx - cx, dy - cy)) > 2) return o;
    const turn = (Math.atan2(dy - cy, dx - cx) - Math.atan2(by - ay, bx - ax)) / RAD, deg = Math.abs(turn) < 0.01 ? 0 : turn;
    const m = spin({ x: o.x + o.w / 2 - ax, y: o.y + o.h / 2 - ay }, deg), rot = (o.rot ?? 0) + deg;
    return { ...o, x: cx + m.x - o.w / 2, y: cy + m.y - o.h / 2, ...(rot ? { rot } : { rot: undefined }), at: now };
  });
  return moved.filter((o) => !s.panels.some((p) => overlap(o, p, 2)));
}

export function omitModules<T extends Segment>(segments: T[], ids: ReadonlySet<number>): T[] {
  return segments.map((s) => {
    const go = s.panels.filter((p) => ids.has(p.id));
    if (!go.length) return s;
    const at = edge(s);
    return { ...s, panels: s.panels.filter((p) => !ids.has(p.id)), omitted: [...offOf(s), ...go.map((p) => ({ ...p, at }))] };
  });
}

/** Switches back on the given ones, or all of them without `ids`. */
export function restoreModules<T extends Segment>(segments: T[], ids?: ReadonlySet<number>): T[] {
  return segments.map((s) => {
    const off = offOf(s), back = ids ? off.filter((o) => ids.has(o.id)) : off;
    if (!back.length) return s;
    const taken = new Set(s.panels.map((p) => p.id));
    let top = Math.max(0, ...taken, ...back.map((o) => o.id));
    return { ...s, panels: [...s.panels, ...back.map(({ at: _at, ...p }) => (taken.has(p.id) ? { ...p, id: ++top } : p))], omitted: off.filter((o) => !back.includes(o)) };
  });
}

export const offModules = (segments: Segment[]): OffModule[] => segments.filter((s) => s.visible !== false).flatMap(offOf);
