// Wind pressure per roof zone, worked out here from the design, the same arithmetic as the engine's
// POST roof/structural (helio-sim structural.rs, ruleset 2026-12-26). A pure function of the design, so there is
// no answer to wait for, keep or let go stale. wind.test.ts holds it against answers the engine gave.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { mountingInputs, type Zone } from "../mounting";
import { zoneInputs, type ZoneInputs } from "../roofZones.data";

/** Lowest height of the table, and alpha and gradient height per exposure (ASCE 7-16 table 26.10-1). */
const MIN_Z_M = 4.6, KD = 0.85;
const EXPOSURE = { B: { alpha: 7, zg: 365.76 }, C: { alpha: 9.5, zg: 274.32 }, D: { alpha: 11.5, zg: 213.36 } };
export const ZONE_IDS: readonly Zone[] = ["interior", "edge", "corner"];

export interface Pressure { uplift: number; down: number; shear: number }
export interface Wind {
  /** Velocity pressure at roof height, N/m². null while speed, height or exposure is missing. */
  q: number | null;
  /** null until q, the edge width, all nine coefficients and their source are there. */
  zones: Record<Zone, Pressure> | null;
  /** Clamp capacity in N; null without a value and its source. */
  cap: { uplift: number | null; shear: number | null };
  /** Seismic coefficient on the ballast; null while its data are not given. */
  cs: number | null;
}

/** A coefficient table that cannot be right is not used: nothing is zero or less, and suction at a corner is no less than at an edge, at an edge no less than in the middle. */
export function coefGaps(z: ZoneInputs): string[] {
  const up = ZONE_IDS.map((n) => z.coef[n]?.uplift), every = ZONE_IDS.flatMap((n) => [z.coef[n]?.uplift, z.coef[n]?.down, z.coef[n]?.shear]), all = every.every((c) => typeof c === "number");
  if (!all || !z.edgeM || !z.coefSource.trim()) return ["coef"];
  return [...(every.some((c) => !(c! > 0)) || up[2]! < up[1]! || up[1]! < up[0]! ? ["coefOrder"] : []), ...(z.edgeM < 0.9 ? ["edgeSmall"] : [])];
}

export function roofWind(layout: SavedLayout | null, d: StudioDesign, speed?: number): Wind {
  const m = mountingInputs(layout), z = zoneInputs(layout), v = speed ?? m.windMs;
  const terrain = m.exposure ? EXPOSURE[m.exposure] : null;
  const q = !d.ground && v && z.windSource.trim() && m.heightM && terrain && m.heightM <= terrain.zg && z.kzt !== null && z.kzt >= 1
    ? 0.613 * z.kzt * KD * v * v * 2.01 * (Math.max(MIN_Z_M, m.heightM) / terrain.zg) ** (2 / terrain.alpha) : null;
  const zones = q !== null && !coefGaps(z).length ? Object.fromEntries(ZONE_IDS.map((n) => [n, { uplift: q * z.coef[n]!.uplift!, down: q * z.coef[n]!.down!, shear: q * z.coef[n]!.shear! }])) as Record<Zone, Pressure> : null;
  const sourced = z.clampSource.trim() && z.clampUpliftN !== null && z.clampShearN !== null;
  let cs: number | null = null;
  if (z.seismicSource.trim() && z.sds !== null && z.rp && z.ip !== null && m.heightM) cs = Math.min(1.6 * z.sds * z.ip, Math.max(0.3 * z.sds * z.ip, (0.4 * z.sds * 3 * z.ip) / z.rp));
  return { q, zones, cap: { uplift: sourced ? z.clampUpliftN : null, shear: sourced ? z.clampShearN : null }, cs };
}
