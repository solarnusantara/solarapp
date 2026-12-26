// Strings joined before the inverter: a Y connector or a combiner box beside it. The strings keep their own cables
// up to there, so their lengths and voltage drop stay as drawn; only the joining part and its current are new.
import { IEC_DC_CABLES, calcDcVoltageDropPct, type ElectricalSolution, type IecCableOption } from "../electricalEngine";
import type { StudioDesign } from "./design";
import type { InverterRow } from "./electrical";

export const JOIN_KINDS = { y: "Konektor Y", box: "Combiner box" } as const;
export interface Join { tag: string; inverter: number; label: string; mppt: number; kind: keyof typeof JOIN_KINDS; strings: number; /** Current of all its strings, Isc. */ iscA: number; /** Smallest string cable that carries 1,25 × that; null when none does. */ out: IecCableOption | null; /** Its length, typed; null until then. */ outM: number | null; /** What it adds to the drop of its strings, %. */ dropPct: number | null }

const outCable = (s: ElectricalSolution, iscA: number) => IEC_DC_CABLES.filter((c) => c.material === s.stringCable.material && c.ampacityA >= 1.25 * iscA).sort((a, b) => a.sizeMm2 - b.sizeMm2)[0] ?? null;
/** The one cable after a join. It carries every string of the MPPT, at the voltage of a string. */
export function joinOut(s: ElectricalSolution, i: number, mppt: number, strings: number, volts: number): { out: IecCableOption | null; outM: number | null; dropPct: number | null } {
  const o = s.optimiser, out = outCable(s, strings * (o ? o.iOut ?? 0 : s.moduleSpec.isc)), typed = Number(s.joinOutM?.[`${i}/${mppt}`]), outM = typed > 0 ? typed : null;
  return { out, outM, dropPct: out && outM && (!o || (o.iOut && o.vString)) ? calcDcVoltageDropPct(outM, strings * (o ? o.iOut! : s.moduleSpec.imp), o ? o.vString! : volts, out) : null };
}

export function joinList(d: StudioDesign, rows: InverterRow[]): Join[] {
  const s = d.solution;
  if (!s?.joins) return [];
  const out: Join[] = [];
  for (const r of rows) for (const m of r.mppt) {
    const kind = s.joins[`${r.index}/${m.mppt}`];
    if (!kind || !(kind in JOIN_KINDS) || m.strings < 2) continue;
    const iscA = m.strings * (s.optimiser ? s.optimiser.iOut ?? NaN : s.moduleSpec.isc);
    out.push({ tag: `XC${out.length + 1}`, inverter: r.index, label: r.label, mppt: m.mppt, kind, strings: m.strings, iscA, ...joinOut(s, r.index, m.mppt, m.strings, (s.stringVmpNomV * m.longest) / (s.chosenModulesPerString || 1) || s.stringVmpNomV) });
  }
  return out;
}
export const joinText = (j: Join): string => `${j.tag} ${JOIN_KINDS[j.kind]}, ${j.strings} string, ${j.label} MPPT ${j.mppt}`;
