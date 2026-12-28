// The two home runs of every string: from its plus end and from its minus end to its inverter, each along
// its own route. Module leads between neighbours are not cable that is bought.
import { cablePath, type Route } from "../pv/cableRoute";
import { stringPlan, type PvString } from "./cad/strings";
import type { StudioDesign } from "./design";

/** Added to every DC conductor for the way up and down at both ends, until the site gives its own figure. */
export const DC_EXTRA_M = 4;
export interface Run extends Route { m: number }
export interface StringRun extends PvString { plus: Run; minus: Run }

/** Routing every string takes time on a big plant, and one design is asked for it many times. */
const known = new WeakMap<StudioDesign, StringRun[]>();
export function stringRuns(d: StudioDesign): StringRun[] {
  let runs = known.get(d);
  if (!runs) known.set(d, (runs = route(d)));
  return runs;
}
function route(d: StudioDesign): StringRun[] {
  const s = d.solution;
  if (!s) return [];
  const block: number[] = [];
  d.segments.forEach((g, i) => { for (let k = 0; k < g.modules; k++) block.push(i); });
  const modules = d.panels.map((p, i) => ({ x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot, inverter: s.panelClusterMap.get(p.id) ?? 0, side: s.panelSideMap.get(p.id) ?? 0, block: block[i] ?? 0, part: p.part }));
  const rows = s.stringGroups.map((g, index) => ({ index, slots: g.slots }));
  const plan = stringPlan(modules, rows as any, s.chosenModulesPerString, s.manualStrings, d.panels.map((p) => p.id), d.stringOpts);
  const extra = d.site.dcExtraM ?? DC_EXTRA_M;
  return plan.strings.flatMap((x): StringRun[] => {
    const pin = s.inverterPins[x.inverter];
    if (!pin || !x.at.length) return [];
    const run = (i: number): Run => { const p = modules[i], r = cablePath({ x: p.x + p.w / 2, y: p.y + p.h / 2 }, pin, s.trays); return { ...r, m: Math.max(5, r.mm / 1000 + extra) }; };
    return [{ ...x, plus: run(x.at[0]), minus: run(x.at[x.at.length - 1]) }];
  });
}
