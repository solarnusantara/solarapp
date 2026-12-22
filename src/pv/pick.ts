interface Box { x: number; y: number; w: number; h: number }

/** Ids of the modules a selection rectangle touches. Hidden segments are left alone. */
export function modulesIn(segments: ReadonlyArray<{ visible: boolean; panels: ReadonlyArray<Box & { id: number }> }>, r: Box): number[] {
  return segments.filter((s) => s.visible).flatMap((s) => s.panels)
    .filter((p) => p.x < r.x + r.w && p.x + p.w > r.x && p.y < r.y + r.h && p.y + p.h > r.y).map((p) => p.id);
}
