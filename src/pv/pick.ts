import { overlap, type TurnedBox } from "./turned";

interface Box { x: number; y: number; w: number; h: number }

/** Ids of the modules a selection rectangle touches. Hidden segments are left alone. */
export function modulesIn(segments: ReadonlyArray<{ visible: boolean; panels: ReadonlyArray<TurnedBox & { id: number }> }>, r: Box): number[] {
  return segments.filter((s) => s.visible).flatMap((s) => s.panels)
    .filter((p) => overlap(p, r)).map((p) => p.id);
}
