// Indonesian words for the printed reports. helio's own `label` is Indonesian; only the ones that are
// still half English are rewritten here.
import type { StageSummary } from "../engine/types";
import type { OptionalDerate } from "../engine/types/OptionalDerate";
import { DASH, dec, n } from "./format";

const ID_LABEL: Record<string, string> = {
  ghi: "Iradiasi horizontal global (GHI)",
  nameplate_power: "Energi nominal array (nameplate)",
  shading_beam_loss: "Bayangan cahaya langsung (sel/substring)",
  shading_diffuse_loss: "Bayangan cahaya difus (sky view factor)",
  inverter_overpower_loss: "Kelebihan daya (di atas daya AC nominal)",
  inverter_underpower_loss: "Daya kurang (di bawah daya minimum inverter)",
  inverter_overvoltage_loss: "Tegangan lebih (di atas V_mppt,max)",
  inverter_undervoltage_loss: "Tegangan kurang (di bawah V_mppt,min)",
  inverter_night_tare_loss: "Konsumsi malam inverter",
  energy_to_grid_power: "Setelah kabel AC",
  transformer_power: "Trafo",
  rsd_loss_power: "Rugi standby RSD per perangkat",
};

type Named = { key: string; label: string };

/** "Loss Fraction" text for DC/AC wiring: `stc` basis reads "X % at STC"; flat/absent reads "X % (rata setahun)" since the number is not an STC fraction there. */
export function wiringLossLabel(d: OptionalDerate, digits: number): string {
  if (d.mode !== "pct") return "Tidak diterapkan";
  if (!Number.isFinite(d.pct)) return DASH;
  return `${n(d.pct, digits)} % ${d.basis === "stc" ? "pada STC" : "(rata setahun)"}`;
}

/** Name of a loss_tree stage or of one of its sub-losses. */
export const stageLabel = (s: StageSummary | Named): string => ID_LABEL[s.key] ?? s.label;

/** The ten system loss slices, in report order, bound to the loss_tree stage that produces each. */
export const LOSS_SLICES: ReadonlyArray<{ key: string; name: string; color: string }> = [
  { key: "shaded_irradiance", name: "Bayangan", color: "#0e7490" },
  { key: "effective_irradiance", name: "Pantulan", color: "#b45309" },
  { key: "soiled_irradiance", name: "Soiling", color: "#16a34a" },
  { key: "module_irradiance_derated_power", name: "Iradiasi rendah", color: "#6d28d9" },
  { key: "module_mpp_power", name: "Suhu", color: "#ea580c" },
  { key: "module_power", name: "Mismatch", color: "#2563eb" },
  { key: "optimal_dc_power", name: "Kabel DC", color: "#9ca3af" },
  { key: "actual_dc_power", name: "Clipping", color: "#be185d" },
  { key: "ac_power", name: "Inverter", color: "#ec4899" },
  { key: "energy_to_grid_power", name: "Sistem AC", color: "#0f766e" },
];

// ---------------- racking, demand, cell temperature ----------------
const RACKING_ID: Record<string, string> = { fixed_tilt: "Rak miring (fixed tilt)", flush_mount: "Menempel atap (flush mount)", east_west: "Timur-barat (east-west)", carport: "Kanopi parkir (carport)", ground_mount: "Di atas tanah (ground mount)", tracker: "Tracker" };
const RACKING_KEYS: Record<string, string> = { fixedtilt: "fixed_tilt", flushmount: "flush_mount", eastwest: "east_west", carport: "carport", groundmount: "ground_mount", tracker: "tracker" };

/** helio spells the racking differently per endpoint (`flush_mount` in the input, `flushmount` in production.design): one key. */
export function normalizeRacking(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const squashed = v.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return RACKING_KEYS[squashed] ?? v.trim().toLowerCase().replace(/[\s-]+/g, "_");
}
/** The racking in words; null when there is no racking. */
export function rackingLabel(v: unknown): string | null {
  const k = normalizeRacking(v);
  return k ? RACKING_ID[k] ?? k.replace(/_/g, " ") : null;
}
/** The system type in one phrase, per racking. */
export function mountingPhrase(v: unknown): string | null {
  const k = normalizeRacking(v);
  if (!k) return null;
  return ({ fixed_tilt: "Meja modul di atas bangunan", flush_mount: "Modul menempel di atap", east_west: "Meja timur-barat di atas bangunan", carport: "Struktur kanopi parkir (carport)", ground_mount: "Meja modul di atas tanah", tracker: "Tracker di atas tanah" } as Record<string, string>)[k] ?? rackingLabel(v);
}

/** Demand: unlimited grid load when the site may export physically or no consumption limit exists, else the load profile in words. */
export function usersNeedsLabel(exportMode: unknown, consumptionSource: unknown): string {
  const src = typeof consumptionSource === "string" ? consumptionSource.trim() : "";
  const open = "Beban tidak dibatasi (jaringan)";
  if ((typeof exportMode === "string" && exportMode.startsWith("physical_export")) || !src) return open;
  if (src === "profile") return "Profil beban per jam (hari tipikal x konsumsi bulanan)";
  const words = src.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A value with its unit; the unit is left off when there is no value. */
const u = (v: unknown, digits: number, unit = "") => (typeof v === "number" && Number.isFinite(v) ? `${n(v, digits)}${unit}` : DASH);
/** Thermal loss factor block: heading plus [label, value] rows, never raw field names. */
export function thermalRows(tm: unknown): { heading: string; rows: Array<[string, string]> } | null {
  const t = tm as Record<string, unknown> | null | undefined;
  if (!t || typeof t.model !== "string") return null;
  const eff = typeof t.module_efficiency === "number" ? (t.module_efficiency <= 1 ? t.module_efficiency * 100 : t.module_efficiency) : null;
  switch (t.model) {
    case "pvsyst": return { heading: "Suhu modul mengikuti iradiasi", rows: [
      ["Uc (tetap)", u(t.u_c, 1, " W/m²K")], ["Uv (angin)", u(t.u_v, 1, " W/m²K/m/s")],
      ["Koef. serapan", u(t.alpha_absorption, 2)], ["Efisiensi modul", u(eff, 2, " %")]] };
    case "faiman": return { heading: "Suhu modul: model Faiman", rows: [["U0 (tetap)", u(t.u0, 1, " W/m²K")], ["U1 (angin)", u(t.u1, 1, " W/m²K/m/s")]] };
    case "sapm": return { heading: "Suhu modul: model Sandia (SAPM)", rows: [["a", u(t.a, 2)], ["b", u(t.b, 4)], ["Delta T (sel-modul)", u(t.delta_t, 1, " °C")]] };
    case "noct_sam": return { heading: "Suhu modul: model NOCT (SAM)", rows: [
      ["NOCT", u(t.noct_c, 1, " °C")], ["Efisiensi modul", u(eff, 2, " %")], ["Transmitansi-absorptansi", u(t.transmittance_absorptance, 2)],
      ["Tinggi array", u(t.array_height, 0)], ["Jarak pasang", u(t.mount_standoff_in, 1, " in")]] };
    default: return { heading: `Suhu modul: ${t.model}`, rows: [] };
  }
}

/** Calculation models as engineers write them; an unknown one keeps the engine's word. */
const MODEL_ID: Record<string, string> = {
  perez: "Perez", hay_davies: "Hay-Davies", isotropic: "Isotropik", dirint: "DIRINT", erbs: "Erbs",
  physical: "Fisik", ashrae: "ASHRAE", martin_ruiz: "Martin-Ruiz", pan_profile: "Profil PAN",
  sapm: "Sandia (SAPM)", faiman: "Faiman", pvsyst: "Uc/Uv", noct_sam: "NOCT (SAM)",
};
export const modelLabel = (v: string): string => MODEL_ID[v] ?? v;
/** Headings of the temperature model's own parameters. */
const PARAM_ID: Record<string, string> = { u_c: "Uc", u_v: "Uv", alpha_absorption: "Serapan", module_efficiency: "Efisiensi modul", u0: "U0", u1: "U1", a: "a", b: "b", delta_t: "Delta T", noct_c: "NOCT", transmittance_absorptance: "Transmitansi", array_height: "Tinggi array", mount_standoff_in: "Jarak pasang (in)" };
export const paramLabel = (k: string): string => PARAM_ID[k] ?? k;
