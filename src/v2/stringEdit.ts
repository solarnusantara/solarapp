// Changes to hand-drawn strings, one module or one string at a time. A module is never in two strings.
import type { ManualString } from "../electricalEngine";
import type { SavedLayout } from "../engine/layoutStore";
import { stringPlan } from "./cad/strings";
import type { StudioDesign } from "./design";
import { planOf } from "./drawings";
import { inverterRows } from "./electrical";

/** The strings as the drawings show them now: the starting point for changing them. */
export function currentStrings(d: StudioDesign, layout: SavedLayout | null): ManualString[] {
  const s = d.solution, plan = planOf(d, layout);
  if (!s || !plan) return [];
  if (s.manualStrings) return s.manualStrings;
  return stringPlan(plan.modules, (b) => `${plan.blocks[b]?.tilt}/${plan.blocks[b]?.azimuth}`, inverterRows(d), s.chosenModulesPerString).strings.map((x) => ({ inverter: x.inverter, mppt: x.mppt, modules: x.at.map((i) => d.panels[i].id) }));
}
/** Puts modules into string `at`, taking them out of any other one. */
export const give = (list: ManualString[], at: number, ids: number[]): ManualString[] => {
  const set = new Set(ids);
  return list.map((s, i) => {
    if (i === at) { const add = ids.filter((id) => !s.modules.includes(id)); return add.length ? { ...s, modules: [...s.modules, ...add] } : s; }
    return s.modules.some((id) => set.has(id)) ? { ...s, modules: s.modules.filter((id) => !set.has(id)) } : s;
  });
};
export const take = (list: ManualString[], ids: number[]): ManualString[] => list.map((s) => (s.modules.some((id) => ids.includes(id)) ? { ...s, modules: s.modules.filter((id) => !ids.includes(id)) } : s));
/** The MPPT of an inverter with the fewest strings, for a new one. */
export function freeMppt(list: ManualString[], inverter: number, mppts: number): number {
  const count = Array.from({ length: Math.max(1, mppts) }, (_, k) => list.filter((s) => s.inverter === inverter && s.mppt === k + 1).length);
  return count.indexOf(Math.min(...count)) + 1;
}
