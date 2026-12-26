// Everything the full calculation asks for that the project already knows. A field somebody filled wins; an emptied field is automatic again.
import type { EconomicsData, PowerCalculatorData } from "../api";
import type { StudioDesign } from "../v2/design";
import { acVoltage } from "../v2/electrical";
import { num } from "../v2/format";
import type { ComponentKind, ComponentSku, EngineInputs } from "./types/local";

export interface AutoField { label: string; value: string; from: string }
export interface AutoInputs { values: Partial<EngineInputs>; fields: AutoField[]; /** What only a person knows, with the screen where it belongs. */ missing: Array<{ keys: Array<keyof EngineInputs>; text: string; to: "calculator" | "economics" | "string" | "layout" | null }> }
export interface FoundParts { module: ComponentSku | null; inverter: ComponentSku | null; /** false while the search is still going on. */ done: boolean }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** The same model, however it is punctuated. A longer name counts only when it repeats the whole model: "LR8-66HGD-620M" is not "LR8-66HGD-600M". */
export function sameModel(list: ComponentSku[], kind: ComponentKind, model: string, watts: number): ComponentSku | null {
  const want = plain(model), near = list.filter((s) => s.kind === kind && s.characterizations.length && Math.abs(s.nameplate_w - watts) <= watts * 0.005);
  return near.find((s) => plain(s.model) === want) ?? near.find((s) => plain(s.model).startsWith(want) || want.startsWith(plain(s.model))) ?? null;
}
export const defaultCharacterization = (s: ComponentSku): string => (s.characterizations.find((c) => c.is_default) ?? s.characterizations[0]).id;

/** "I3/TM" and "I-3" are one tariff; the engine knows it as "I-3". */
export const tariffCode = (t: string): string => { const m = /^\s*([A-Z])\s*-?\s*(\d)/i.exec(t); return m ? `${m[1].toUpperCase()}-${m[2]}` : t.trim(); };
/** The only four shapes the engine has. It runs any other word as a factory that never stops, so the form offers just these. */
export const LOAD_SHAPES: Record<string, string> = { commercial_office: "Kantor atau usaha", industrial_2shift: "Industri 2 shift", factory_24_7: "Pabrik 24 jam", cold_storage: "Gudang pendingin" };
const LOADS: Record<string, string> = { I: "industrial_2shift", B: "commercial_office", P: "commercial_office", S: "commercial_office" };
/** Module temperature above air at full sun with a NOCT of 45 °C. */
const HEATING_C = ((45 - 20) / 800) * 1000;

export function autoInputs(x: { design: StudioDesign; bills: PowerCalculatorData | null; economics: EconomicsData | null; parts: FoundParts; saved: Partial<EngineInputs> }): AutoInputs {
  const { design: d, bills, economics, parts } = x, s = d.solution, values: Partial<EngineInputs> = {}, fields: AutoField[] = [], missing: AutoInputs["missing"] = [];
  const blank = (k: keyof EngineInputs) => { const v = x.saved[k]; return v === undefined || v === null || v === ""; };
  const put = (p: Partial<EngineInputs>, label: string, value: string, from: string) => {
    const open = (Object.keys(p) as Array<keyof EngineInputs>).filter(blank);
    if (!open.length) return;
    for (const k of open) (values as any)[k] = p[k];
    fields.push({ label, value, from });
  };
  const need = (keys: Array<keyof EngineInputs>, text: string, to: AutoInputs["missing"][number]["to"]) => { if (keys.some(blank)) missing.push({ keys, text, to }); };

  put({ racking: d.ground ? "fixed_tilt" : "flush_mount" }, "Pemasangan", d.ground ? "Meja miring tetap" : "Menempel atap", "Jenis proyek");
  const micro = d.micro?.plant;
  if (micro) put({ inverter_ac_kw: (micro.units * micro.unitW) / 1000 }, "Daya AC", `${num((micro.units * micro.unitW) / 1000, 1)} kW`, "Mikroinverter");
  if (d.micro && d.config) {
    put({ t_min_c: d.config.tMinC, t_min_source: "Batas desain di Listrik" }, "Suhu terendah", `${num(d.config.tMinC)} °C`, "Listrik, batas desain");
    const air = Math.round(d.config.tMaxCellC - HEATING_C);
    put({ t_amb_max_c: air, t_amb_max_source: `Suhu sel ${num(d.config.tMaxCellC)} °C di Listrik, NOCT dianggap 45 °C` }, "Suhu udara tertinggi", `${num(air)} °C`, "Listrik, batas desain");
    put({ ac_voltage_v: micro?.vac }, "Tegangan AC", `${num(micro?.vac)} V`, "Datasheet mikroinverter");
  }
  if (s && d.config) {
    put({ inverter_ac_kw: s.acNameplateKw }, "Daya AC", `${num(s.acNameplateKw, 1)} kW`, "Listrik, String");
    // The engine takes either a number of inverters or a ratio, never both.
    if (blank("target_dc_ac")) put({ inverter_count: s.inverterCount }, "Jumlah inverter", num(s.inverterCount), "Listrik, String");
    if (!x.saved.string_length_method) put({ string_length_method: "manual", string_len_min: Math.min(s.minModulesPerString, s.chosenModulesPerString), string_len_max: s.chosenModulesPerString, string_len_source: "Desain listrik proyek ini" }, "Modul per string", `${num(s.minModulesPerString)} sampai ${num(s.chosenModulesPerString)}`, "Listrik, String");
    put({ t_min_c: d.config.tMinC, t_min_source: "Batas desain di Listrik" }, "Suhu terendah", `${num(d.config.tMinC)} °C`, "Listrik, batas desain");
    const air = Math.round(d.config.tMaxCellC - HEATING_C);
    put({ t_amb_max_c: air, t_amb_max_source: `Suhu sel ${num(d.config.tMaxCellC)} °C di Listrik, NOCT dianggap 45 °C` }, "Suhu udara tertinggi", `${num(air)} °C`, `Suhu sel ${num(d.config.tMaxCellC)} °C, NOCT dianggap 45 °C`);
    const vac = acVoltage(s.inverter.acVoltage);
    if (vac) put({ ac_voltage_v: vac }, "Tegangan AC", `${num(vac)} V`, "Datasheet inverter");
  }
  for (const [kind, sku, model, id, ch, label] of [
    ["module", parts.module, d.module?.model, "module_sku_id", "module_characterization_id", "Modul"],
    ["inverter", parts.inverter, s?.inverter.model, "inverter_sku_id", "inverter_characterization_id", "Inverter"],
  ] as const) {
    if (!blank(ch) || (kind === "inverter" && d.micro)) continue;
    if (sku) put({ [id]: sku.id, [ch]: defaultCharacterization(sku) }, label, sku.model, "Sama dengan proyek");
    else if (parts.done) missing.push({ keys: [ch], text: `${label} ${model ?? ""} belum ada di perpustakaan perhitungan. Unggah berkasnya di bawah, atau pilih tipe lain`.replace("  ", " "), to: kind === "module" ? "layout" : "string" });
  }

  const months = (bills?.months ?? []).map((m) => Number(m.kwhTotal) || 0).filter((v) => v > 0);
  if (bills?.tariffGroup?.trim()) put({ pln_tariff_code: tariffCode(bills.tariffGroup) }, "Golongan tarif", tariffCode(bills.tariffGroup), "Kalkulator daya");
  if (bills && bills.installedKva > 0) put({ contracted_power_kva: bills.installedKva }, "Daya tersambung", `${num(bills.installedKva, bills.installedKva % 1 ? 1 : 0)} kVA`, "Kalkulator daya");
  if (months.length) { const mean = Math.round(months.reduce((a, b) => a + b, 0) / months.length); put({ monthly_consumption_kwh: mean }, "Konsumsi per bulan", `${num(mean)} kWh`, `Kalkulator daya, rata-rata ${num(months.length)} bulan`); }
  const tariff = blank("pln_tariff_code") ? values.pln_tariff_code ?? "" : String(x.saved.pln_tariff_code), load = LOADS[tariff[0]?.toUpperCase()];
  if (load) put({ load_profile_type: load }, "Pola beban", LOAD_SHAPES[load], `Dugaan dari golongan ${tariffCode(tariff)}`);
  if (economics && economics.capexIdr > 0 && d.dcKwp) { const per = Math.round(economics.capexIdr / d.dcKwp); put({ capex_per_kwp_idr: per }, "Capex per kWp", `Rp ${num(per)}`, "Ekonomi"); }

  const has = (k: keyof EngineInputs) => values[k] !== undefined;
  const customer = (["pln_tariff_code", "contracted_power_kva", "monthly_consumption_kwh"] as const).filter((k) => !has(k));
  if (customer.length) need([...customer], `Data pelanggan: ${customer.map((k) => ({ pln_tariff_code: "golongan tarif", contracted_power_kva: "daya tersambung", monthly_consumption_kwh: "konsumsi per bulan" })[k]).join(", ")}`, "calculator");
  if (!has("load_profile_type") && !customer.includes("pln_tariff_code")) need(["load_profile_type"], "Pola beban", null);
  if (!has("capex_per_kwp_idr")) need(["capex_per_kwp_idr"], "Capex", "economics");
  return { values, fields, missing };
}

/** What to store: only what a person set. A value equal to the automatic one stays automatic and keeps following the project. */
export function ownInputs(next: EngineInputs, auto: Partial<EngineInputs>): EngineInputs {
  const out: any = { ...next };
  for (const k of Object.keys(auto) as Array<keyof EngineInputs>) if (out[k] === auto[k]) { if (["pln_tariff_code", "contracted_power_kva", "monthly_consumption_kwh", "load_profile_type", "capex_per_kwp_idr", "inverter_ac_kw"].includes(k)) out[k] = ""; else delete out[k]; }
  return out;
}
export const withAuto = (saved: EngineInputs, auto: Partial<EngineInputs>): EngineInputs => ({ ...saved, ...auto });
