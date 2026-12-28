// What a layout that is not stored yet would give: its strings and cable at once, its energy after a simulation.
import type { SavedLayout } from "../engine/layoutStore";
import { fetchStoredConditions } from "../reports/shared";
import type { Wiring } from "./arrangements";
import { deriveDesign, type StudioDesign } from "./design";
import { hourlyEnergy } from "./evaluate";
import { localLosses, lossesOf } from "./losses";
import { stringRuns } from "./stringRuns";

/** Strings somebody drew belong to the modules that are there now, so another layout is wired from the start. */
export const rewired = (layout: SavedLayout): SavedLayout => {
  const cfg = (layout as any).electricalConfig;
  return cfg ? ({ ...layout, electricalConfig: { ...cfg, manualStrings: null } } as SavedLayout) : layout;
};
/** Null when there are no strings, as with microinverters. */
export function wiringOf(d: StudioDesign): Wiring | null {
  if (!d.solution) return null;
  const runs = stringRuns(d), used = runs.reduce((n, r) => n + r.at.length, 0);
  const place = (i: number) => `${d.panels[i].seg}/${d.panels[i].part ?? 0}`;
  return { string: d.solution.chosenModulesPerString, strings: runs.length, crossing: runs.filter((r) => new Set(r.at.map(place)).size > 1).length, spare: d.panels.length - used, cableM: Math.round(runs.reduce((n, r) => n + r.plus.m + r.minus.m, 0)) };
}
export interface Measured { wiring: Wiring | null; /** Whole project, kWh a year. */ kwh: number | null }
/** Every layout goes through the same hourly simulation, also the present one, so the differences come from the layout. */
export async function measureAll(projectId: string, layouts: SavedLayout[]): Promise<Measured[]> {
  const stored = localLosses(projectId) ?? (await fetchStoredConditions(projectId).catch(() => null));
  return Promise.all(layouts.map(async (l) => {
    const layout = rewired(l), design = deriveDesign(layout, null), { energy } = await hourlyEnergy(projectId, layout, design, lossesOf(layout, stored)).catch(() => ({ energy: null }));
    // The simulation takes every module; one in no string gives nothing.
    const wiring = wiringOf(design), on = wiring && design.modules ? 1 - wiring.spare / design.modules : 1;
    return { wiring, kwh: energy ? energy.p50Kwh * on : null };
  }));
}
