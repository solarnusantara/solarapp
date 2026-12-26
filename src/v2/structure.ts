// First check of what the array adds to a roof, from the drawn modules. A value nobody supplied stays null.
import type { MountingInputs, Takeoff } from "./mounting";

export const G = 9.80665;
/** Data of the roof member under the rails, from the building's structural drawings. */
export interface MemberInputs { purlinSpacingM: number | null; purlinSpanM: number | null; wCm3: number | null; iCm4: number | null; eMpa: number; limitMpa: number | null; deflection: number; upliftCoef: number | null }
export const DEFAULT_MEMBER: MemberInputs = { purlinSpacingM: null, purlinSpanM: null, wCm3: null, iCm4: null, eMpa: 200000, limitMpa: null, deflection: 240, upliftCoef: null };

export interface LoadResult {
  /** Characteristic dead load of modules and rails over the module area, kN/m². */
  dead: number | null; moduleDead: number | null; railDead: number | null;
  /** Total weight, kN. */
  totalKn: number | null;
  perSupportKn: number | null;
  /** 0,9 D + 1,0 W, upwards positive, kN per support. */
  upliftKn: number | null;
  line: number | null; momentKnm: number | null; stressMpa: number | null; deflectionMm: number | null; deflectionLimitMm: number | null;
}

export function roofLoads(a: { modules: number; moduleKg: number | null; areaM2: number; takeoff: Takeoff; mounting: MountingInputs; q: number | null; member: MemberInputs; /** Everything the purlin carries, ballast and hardware included; null while a part of it is unknown. */ purlinDead?: number | null }): LoadResult {
  const { areaM2, takeoff: t, mounting: m, member: b, q } = a;
  const moduleDead = a.moduleKg === null || !areaM2 ? null : (a.moduleKg * a.modules * G) / 1000 / areaM2;
  const railDead = m.railKgPerM === null || !areaM2 ? null : (m.railKgPerM * t.railM * G) / 1000 / areaM2;
  const dead = moduleDead === null || railDead === null ? null : moduleDead + railDead;
  const totalKn = dead === null ? null : dead * areaM2;
  const per = (v: number | null) => (v === null || !t.supports ? null : v / t.supports);
  const net = totalKn === null || q === null || b.upliftCoef === null ? null : q * b.upliftCoef * areaM2 - 0.9 * totalKn;
  const carried = a.purlinDead === undefined ? dead : a.purlinDead;
  const line = carried === null || b.purlinSpacingM === null ? null : carried * b.purlinSpacingM;
  const L = b.purlinSpanM;
  const momentKnm = line === null || L === null ? null : (line * L * L) / 8;
  return {
    dead, moduleDead, railDead, totalKn, perSupportKn: per(totalKn), upliftKn: per(net), line, momentKnm,
    stressMpa: momentKnm === null || !b.wCm3 ? null : (momentKnm * 1000) / b.wCm3,
    // kN/m is N/mm; cm4 to mm4 is 10^4.
    deflectionMm: line === null || L === null || !b.iCm4 ? null : (5 * line * (L * 1000) ** 4) / (384 * b.eMpa * b.iCm4 * 1e4),
    deflectionLimitMm: L === null ? null : (L * 1000) / b.deflection,
  };
}
