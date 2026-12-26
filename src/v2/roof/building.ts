// Heights of the building itself: eave, ridge, gutter, and the parapet on each edge of a roof. Nothing here has a default.
import type { SavedLayout } from "../../engine/layoutStore";
import { surveyOf } from "../survey";

export interface Building { eaveM?: number; ridgeM?: number; gutterM?: number }
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

/** `eaveM` falls back to the roof height of the survey, which is the same measurement. */
export function buildingOf(layout: SavedLayout | null | undefined): Building {
  const b = (layout?.settings as any)?.building ?? {};
  return { eaveM: num(b.eaveM) ?? num(surveyOf(layout ?? null).heightM), ridgeM: num(b.ridgeM), gutterM: num(b.gutterM) };
}
/** Height of the parapet on edge i of a segment, in mm; 0 when there is none. */
export const parapetMm = (seg: { parapets?: Array<number | null> }, i: number): number => num(seg.parapets?.[i] ?? undefined) ?? 0;
