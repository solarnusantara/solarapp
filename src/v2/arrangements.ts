// The same roof laid in a few other ways, most power first. The access rule stays what it is: no block gets larger and
// no strip narrower, so only the direction of the modules and of the blocks changes.
import type { FieldSegment, Panel } from "../PVLayout";
import { hasAisles } from "../pv/aisles";

type Patch = Pick<FieldSegment, "orientation"> & Partial<Pick<FieldSegment, "blockXMm" | "blockYMm" | "aisleXMm" | "aisleYMm">>;
export interface Arrangement { key: string; label: string; patch: Patch; modules: number; kwp: number; /** As the segment is set now. */ now: boolean }

export function arrangements(seg: FieldSegment, fill: (s: FieldSegment) => Panel[], most = 3): Arrangement[] {
  const { blockXMm, blockYMm, aisleXMm, aisleYMm } = seg, divided = hasAisles(seg), out: Arrangement[] = [];
  const turnable = divided && (blockXMm !== blockYMm || aisleXMm !== aisleYMm);
  for (const orientation of [seg.orientation, seg.orientation === "portrait" ? "landscape" : "portrait"] as const) for (const turned of turnable ? [false, true] : [false]) {
    const patch: Patch = { orientation, ...(divided && (turned ? { blockXMm: blockYMm, blockYMm: blockXMm, aisleXMm: aisleYMm, aisleYMm: aisleXMm } : { blockXMm, blockYMm, aisleXMm, aisleYMm })) };
    const modules = fill({ ...seg, ...patch }).length, along = (patch.blockXMm ?? 0) >= (patch.blockYMm ?? 0);
    out.push({ key: `${orientation}${turned ? "-t" : ""}`, label: `Modul ${orientation === "portrait" ? "tegak" : "mendatar"}${turnable ? `, blok ${along ? "sejajar" : "melintang"} baris` : ""}`, patch, modules, kwp: (modules * seg.moduleWatts) / 1000, now: orientation === seg.orientation && !turned });
  }
  const best = [...out].sort((a, b) => b.modules - a.modules || Number(b.now) - Number(a.now)).slice(0, most);
  // What is there now stays in the list to compare with.
  return best.some((a) => a.now) ? best : [...best.slice(0, most - 1), out[0]];
}
