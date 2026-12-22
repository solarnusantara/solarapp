// Loss assumptions of a project. They used to live in one browser, so two people could see different energy for the
// same project; now they are part of the shared project document.
import { DEFAULT_CONDITION_PRESETS, type ConditionSetSettings } from "../gisSolarService";
import type { SavedLayout } from "../engine/layoutStore";
import { isNum } from "./format";

export const LOSS_FIELDS = [
  { key: "soilingFlatPct", label: "Debu", max: 50 },
  { key: "shadingLossPct", label: "Bayangan", max: 90 },
  { key: "mismatchLossPct", label: "Beda antar modul (mismatch)", max: 20 },
  { key: "lidLossPct", label: "Penurunan awal modul (LID)", max: 20 },
  { key: "dcWiringLossPct", label: "Kabel DC", max: 20 },
  { key: "acWiringLossPct", label: "Kabel AC", max: 20 },
  { key: "availabilityPct", label: "Ketersediaan sistem", max: 100 },
  { key: "weatherVariabilityPct", label: "Variasi cuaca antar tahun", max: 50 },
  { key: "systemVariabilityPct", label: "Ketidakpastian sistem", max: 50 },
] as const;
export type LossKey = (typeof LOSS_FIELDS)[number]["key"];
export type Losses = Partial<Record<LossKey, number>>;

export interface ProjectLosses { condition: ConditionSetSettings; own: ReadonlySet<string>; /** Set earlier in this browser only; nobody else sees them. */ onlyHere: boolean }

/** `local` is what this browser stored for this project before losses were shared. */
export function lossesOf(layout: SavedLayout | null, local: ConditionSetSettings | null): ProjectLosses {
  const settings = layout?.settings as any;
  const stored = (settings?.losses ?? null) as Losses | null;
  const from: any = stored ?? local ?? {};
  const base = { ...DEFAULT_CONDITION_PRESETS.tropical_flush, ...(stored ? {} : local ?? {}), ...settings?.conditions } as ConditionSetSettings;
  const own = new Set<string>();
  for (const { key } of LOSS_FIELDS) if (isNum(from[key])) { (base as any)[key] = from[key]; own.add(key); }
  return { condition: base, own, onlyHere: !stored && !!local };
}

export function localLosses(projectId: string): ConditionSetSettings | null {
  try { const raw = localStorage.getItem(`solarapp_condition_set_${projectId}`); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
