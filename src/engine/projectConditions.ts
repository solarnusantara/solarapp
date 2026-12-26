// The project's own loss assumptions, handed to the full calculation. Without this the same project had two sets of
// losses: the one everybody sees in Energi, and the built-in one of the engine, which leaves most of them out.
import type { ConditionSet } from "./types";
import type { ConditionSetSettings } from "../gisSolarService";
import { decidedByMlpe, type Conversion } from "../v2/mlpe";
import { num } from "../v2/format";

const months = (v: number) => Array(12).fill(v) as ConditionSet["soiling_pct"];
const pct = (v: number): ConditionSet["ac_loss"] => (v > 0 ? { mode: "pct", pct: v } : { mode: "not_applied" });

/**
 * Sandia sets (King et al. 2004, SAND2004-3535, table 1) by how the array is mounted. A module on rails close to the
 * roof runs hotter than one on an open rack.
 */
const CLOSE_ROOF: ConditionSet["temperature_model"] = { model: "sapm", a: -2.98, b: -0.0471, delta_t: 1 };
/** What the engine starts from. */
const OPEN_RACK: ConditionSet["temperature_model"] = { model: "sapm", a: -3.56, b: -0.075, delta_t: 3 };

type Field = "inverter_efficiency_pct" | "soiling_pct" | "mismatch" | "lid" | "dc_wiring" | "ac_loss" | "availability" | "temperature_model";
export type AppliedConditions = Partial<Pick<ConditionSet, Field>>;
const LABEL: Record<Field, string> = {
  inverter_efficiency_pct: "efisiensi konversi", soiling_pct: "debu", mismatch: "beda antar modul", lid: "penurunan awal modul", dc_wiring: "kabel DC", ac_loss: "kabel AC", availability: "ketersediaan", temperature_model: "suhu modul",
};

/** What the project says, in the engine's words. */
export function wantedConditions(c: ConditionSetSettings, racking: string | undefined, base: ConditionSet, conv?: Conversion, last?: AppliedConditions | null): AppliedConditions {
  const out: AppliedConditions = {};
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (ok(c.soilingFlatPct)) out.soiling_pct = months(c.soilingFlatPct);
  if (ok(c.mismatchLossPct)) out.mismatch = { ...base.mismatch, pct: c.mismatchLossPct };
  if (ok(c.lidLossPct)) out.lid = pct(c.lidLossPct);
  if (ok(c.dcWiringLossPct)) out.dc_wiring = pct(c.dcWiringLossPct);
  if (ok(c.acWiringLossPct)) out.ac_loss = pct(c.acWiringLossPct);
  if (ok(c.availabilityPct)) out.availability = c.availabilityPct < 100 ? { mode: "annual", pct: Math.round((100 - c.availabilityPct) * 1e6) / 1e6 } : { mode: "not_applied" };
  if (racking) out.temperature_model = racking === "flush_mount" && c.rackingType !== "tilted" ? CLOSE_ROOF : base.temperature_model;
  for (const k of conv ? decidedByMlpe(conv) : []) {
    if (k === "mismatchLossPct") out.mismatch = { ...base.mismatch, pct: 0 };
    else out.dc_wiring = pct(0);
  }
  // A microinverter is the conversion itself. Once a run put its figure there, a later string run has to take it out again.
  if (conv?.kind === "micro") out.inverter_efficiency_pct = conv.plant.effPct;
  else if (last?.inverter_efficiency_pct !== undefined) out.inverter_efficiency_pct = base.inverter_efficiency_pct;
  return out;
}

/** Key order and `null` against absent make no difference. */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b || (a ?? null) === (b ?? null)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same((a as any)[k], (b as any)[k]));
};

/**
 * A field follows the project while it holds the engine's built-in value or the value the last run put there. Anything
 * else was set by hand under "Asumsi simulasi" and stays; restoring the built-in preset there makes it automatic again.
 */
export function mergeConditions(cur: ConditionSet, wanted: AppliedConditions, builtIn: ConditionSet, last: AppliedConditions | null | undefined, /** Set whatever was there: figures that belong to the equipment. */ forced: readonly string[] = []): { params: ConditionSet; applied: AppliedConditions; changed: boolean; kept: string[] } {
  const params: any = { ...cur }, applied: any = {}, kept: string[] = [];
  let changed = false;
  for (const k of Object.keys(wanted) as Field[]) {
    if (!same(cur[k], wanted[k])) {
      if (!forced.includes(k) && !same(cur[k], builtIn[k]) && !(last && k in last && same(cur[k], last[k]))) { kept.push(LABEL[k]); continue; }
      params[k] = wanted[k];
      changed = true;
    }
    applied[k] = wanted[k];
  }
  return { params, applied, changed, kept };
}

const OWN: Partial<Record<string, Field>> = { soilingFlatPct: "soiling_pct", mismatchLossPct: "mismatch", lidLossPct: "lid", dcWiringLossPct: "dc_wiring", acWiringLossPct: "ac_loss", availabilityPct: "availability", rackingType: "temperature_model" };
/** Losses of the project that are no longer what the run used. A field set by hand in the calculation is not in `applied`. */
export function changedLosses(applied: AppliedConditions | null | undefined, c: ConditionSetSettings, own: ReadonlySet<string>, racking?: string): string[] {
  if (!applied) return [];
  const now = wantedConditions(c, racking, { mismatch: applied.mismatch, temperature_model: OPEN_RACK } as ConditionSet);
  return [...own].flatMap((k) => { const f = OWN[k]; return f && f in applied && !same(applied[f], now[f]) ? [LABEL[f]] : []; });
}

/** Shade is worked out from the drawn objects; a percentage typed for the project has no place in it. */
export const shadeNote = (typed: number | null): string | null =>
  typed === null ? null : `[SHADING_FROM_LAYOUT] Bayangan ${num(typed, 1)}% yang diisi untuk proyek tidak dipakai di sini. Bayangan dihitung dari penghalang yang digambar.`;
