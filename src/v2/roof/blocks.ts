// The one answer to "how many ballast blocks are on this roof", for the bill of quantities, the wind check and the dead load.
// Blocks per base from the ballast plan win; a project that only typed a number per roof segment keeps that.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { planOf } from "../drawings";
import { zoneInputs } from "../roofZones.data";
import { ballastOf, ballastPlan } from "./ballast";
import { edgeDistance } from "./rules";

export interface RoofBlocks { /** null: some base of that segment has no number yet. */ perSeg: Record<string, number | null>; total: number | null; fromPlan: boolean }

export function roofBlocks(layout: SavedLayout | null, d: StudioDesign): RoofBlocks | null {
  if (!layout || d.ground) return null;
  const segs = ((layout.segments ?? []) as any[]).filter((s) => s.visible !== false && s.panels?.length);
  if (!Object.keys(ballastOf(layout)?.per ?? {}).length) {
    // A roof with no number typed is unknown, not empty; a roof without ballast says 0.
    const own = zoneInputs(layout).blocks, perSeg: Record<string, number | null> = Object.fromEntries(segs.map((s) => [s.id, own[s.id] ?? null]));
    const values = Object.values(perSeg);
    return values.some((v) => v !== null) ? { perSeg, total: values.includes(null) ? null : values.reduce<number>((a, b) => a + b!, 0), fromPlan: false } : null;
  }
  const plan = ballastPlan(layout, planOf(d, layout)?.supports ?? [])!;
  const perSeg: Record<string, number | null> = Object.fromEntries(segs.map((s) => [s.id, plan.bases.length ? 0 : null]));
  // A base belongs to the roof it stands on; one on the very edge, to the nearest.
  const sides = segs.map((s) => ({ s, edges: (s.polygon as any[]).map((a, i) => ({ a, b: s.polygon[(i + 1) % s.polygon.length], seg: s, i })) }));
  for (const base of plan.bases) {
    const home = sides.find((x) => inside(base, x.s.polygon)) ?? sides.reduce((best, x) => (edgeDistance(base, x.edges) < edgeDistance(base, best.edges) ? x : best), sides[0]);
    if (!home) continue;
    const now = perSeg[home.s.id];
    perSeg[home.s.id] = now === null || base.blocks === null ? null : now + base.blocks;
  }
  return { perSeg, total: plan.blocks, fromPlan: true };
}

function inside(p: { x: number; y: number }, poly: Array<{ x: number; y: number }>): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i].y > p.y !== poly[j].y > p.y && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
  return c;
}
