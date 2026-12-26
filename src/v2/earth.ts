// Earth electrode: the inputs somebody measured or decided, and the resistance that follows.
import type { SavedLayout } from "../engine/layoutStore";

/** Grounding data a person has to measure or decide. */
export interface GroundingInputs { soilOhmM: number | null; rodM: number | null; rodMm: number | null }
export const groundingInputs = (l: SavedLayout | null): GroundingInputs => ({ soilOhmM: null, rodM: null, rodMm: null, ...((l?.settings as any)?.grounding ?? {}) });
export const EARTH_MAX_OHM = 5;
/** Resistance to earth of one vertical rod in even soil (Dwight; IEEE 142 table 4-5). */
export function rodOhm(g: GroundingInputs): number | null {
  if (!g.soilOhmM || !g.rodM || !g.rodMm) return null;
  return (g.soilOhmM / (2 * Math.PI * g.rodM)) * (Math.log((8 * g.rodM) / (g.rodMm / 1000)) - 1);
}
