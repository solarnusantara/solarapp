// The one answer to "which wind suction coefficient holds for this roof", for every place that prints or uses it.
// The zone table is the source; projects from before the zones hold a single coefficient, used only while no zone has one.
import type { SavedLayout } from "../engine/layoutStore";
import { num } from "./format";
import { zoneInputs } from "./roofZones.data";

const ZONES = [["interior", "tengah"], ["edge", "tepi"], ["corner", "sudut"]] as const;
export type Uplift =
  /** `high` is what a calculation that knows no zones has to use. */
  | { from: "zones"; low: number; high: number; detail: string }
  | { from: "single"; low: number; high: number; detail: string }
  | { from: "none"; need: string };

export function roofUplift(layout: SavedLayout | null, ground: boolean): Uplift {
  const coef = zoneInputs(layout).coef, zones = ground ? [] : ZONES.map(([k, label]) => ({ label, v: coef[k]?.uplift })), given = zones.filter((z) => typeof z.v === "number" && Number.isFinite(z.v));
  if (given.length) {
    if (given.length < zones.length) return { from: "none", need: `Koefisien hisap zona ${zones.filter((z) => !given.includes(z)).map((z) => z.label).join(" dan ")} belum diisi, di Beban struktur` };
    const all = given.map((z) => z.v as number);
    return { from: "zones", low: Math.min(...all), high: Math.max(...all), detail: given.map((z) => `${z.label} ${num(z.v as number, 2)}`).join(", ") };
  }
  const one = (layout?.settings as any)?.member?.upliftCoef;
  if (typeof one === "number" && Number.isFinite(one)) return { from: "single", low: one, high: one, detail: num(one, 2) };
  return { from: "none", need: ground ? "Butuh koefisien angkat angin dari ahli struktur" : "Butuh koefisien zona atap dari ahli struktur, di Beban struktur" };
}
