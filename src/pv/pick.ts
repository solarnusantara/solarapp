import { corners, overlap, type TurnedBox } from "./turned";

interface Box { x: number; y: number; w: number; h: number }

/** Ids of the modules a selection rectangle touches. Hidden segments are left alone. */
export function modulesIn(segments: ReadonlyArray<{ visible: boolean; panels: ReadonlyArray<TurnedBox & { id: number }> }>, r: Box, /** Only modules wholly inside, as when a CAD box is dragged to the right. */ whole = false): number[] {
  const inside = (p: TurnedBox) => corners(p).every((c) => c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h);
  return segments.filter((s) => s.visible).flatMap((s) => s.panels)
    .filter((p) => (whole ? inside(p) : overlap(p, r))).map((p) => p.id);
}
