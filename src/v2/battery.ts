// The project's battery, typed once and read everywhere (drawings, plan, BoQ, economics, report).
// Results come from the engine; this file only shapes its input, keeps what it answered and adds up money.
import { sourceText } from "../source";
import { K_DEFAULT, K_RANGE, scheduleProblem, tariffRow, type EngineRates } from "../tariff";
import type { BatterySystem } from "../engine/types/BatterySystem";
import type { PeakDayFailure } from "../engine/types/PeakDayFailure";
import { tariffCode } from "../engine/autoInputs";
import { hashOf } from "../engine/designKey";
import type { SavedLayout } from "../engine/layoutStore";
import { num, rupiah } from "./format";

export type BatteryGoal = "peak" | "self" | "backup";
export const GOALS: ReadonlyArray<{ id: BatteryGoal; label: string; hint: string }> = [
  { id: "peak", label: "Pangkas beban puncak", hint: "Baterai melepas saat beban gedung paling tinggi." },
  { id: "self", label: "Simpan lebih siang untuk malam", hint: "Kelebihan PLTS disimpan, dipakai saat matahari turun." },
  { id: "backup", label: "Cadangan saat padam", hint: "Sebagian isi ditahan untuk listrik padam." },
];

/** One cabinet, as its datasheet states it. null: not typed. */
export interface BatteryUnit {
  name: string; /** Where the numbers come from: datasheet title, link. */ source: string; skuId?: string | null; chemistry: "lfp" | "nmc";
  kwh: number | null; chargeKw: number | null; dischargeKw: number | null; socMin: number | null; socMax: number | null; rtePct: number | null;
  acVoltage: number | null; acCurrentA: number | null; phases: 1 | 3;
  widthMm: number | null; depthMm: number | null; heightMm: number | null; weightKg: number | null;
  clearFrontMm: number | null; clearSideMm: number | null; clearBackMm: number | null; priceIdr: number | null;
}
export interface BatteryDesign {
  /** The customer's own WBP factor, with where it is written. */ kFactor?: number | null; kSource?: string;
  goal: BatteryGoal; unit: BatteryUnit; count: number; /** "dc": behind a hybrid inverter. */ coupling: "ac" | "dc";
  reservePct: number | null; /** Discharge only in the peak-tariff hours. */ wbpOnly?: boolean;
  /** Peak goal: follow the last 24 hours, or hold each month to a part of its peak or to a number of kW. */
  target: { mode: "auto" | "pct" | "kw"; value: number | null };
  demandIdrPerKva: number | null; demandSource: string; installIdr: number | null; replaceIdr: number | null; replaceSource: string; replaceYear: number | null;
  /** A blackout to try: month-day, first hour, how many hours. */ outage: { date: string; hour: number; hours: number } | null;
  /** The connection the customer would ask PLN for without a battery. The present one is the project's own. */
  upgradeKva: number | null; powerFactor: number | null; feeBand: FeeBand | "own" | null; feeIdrPerVa: number | null; feeSource: string;
  /** Head room kept when saying the present connection is enough, percent. null: the shown allowance. */ marginPct: number | null;
  /** Yearly upkeep of the battery. null: not included, and every screen says so. */ omIdr: number | null;
  /** Year of the load data, typed only when the file does not give one. */ loadYear: number | null;
}

/** The engine's own defaults (helio BatterySystem, round trip from NREL SAM's LFP case). Shown, and replaced by the datasheet. */
export const DEFAULTS = { socMin: 5, socMax: 95, rtePct: 91 } as const;
export const DEFAULT_SOURCE = "bawaan mesin hitung helio (efisiensi bolak-balik dari contoh LFP NREL SAM)";

const EMPTY_UNIT: BatteryUnit = { name: "", source: "", chemistry: "lfp", kwh: null, chargeKw: null, dischargeKw: null, socMin: null, socMax: null, rtePct: null, acVoltage: null, acCurrentA: null, phases: 3, widthMm: null, depthMm: null, heightMm: null, weightKg: null, clearFrontMm: null, clearSideMm: null, clearBackMm: null, priceIdr: null };
export const newBattery = (goal: BatteryGoal): BatteryDesign => ({ goal, unit: { ...EMPTY_UNIT }, count: 1, coupling: "ac", reservePct: null, target: { mode: "pct", value: null }, demandIdrPerKva: null, demandSource: "", installIdr: null, replaceIdr: null, replaceSource: "", replaceYear: null, outage: null, upgradeKva: null, powerFactor: null, feeBand: null, feeIdrPerVa: null, feeSource: "", marginPct: null, omIdr: null, loadYear: null });

export function designedBattery(layout: unknown): BatteryDesign | null {
  const b = (layout as SavedLayout | null)?.settings && ((layout as any).settings.battery as BatteryDesign | undefined);
  return b && b.goal && b.unit ? { ...newBattery(b.goal), ...b, unit: { ...EMPTY_UNIT, ...b.unit }, target: b.target ?? { mode: "pct", value: null } } : null;
}

export interface Battery {
  name: string; count: number; coupling: "ac" | "dc"; goal: BatteryGoal;
  /** Highest discharge of all cabinets together. */ powerKw: number; chargeKw: number; capacityKwh: number; usableKwh: number;
  /** On its AC terminals, all cabinets; null without a current or a voltage. */ acCurrentA: number | null; currentFromDatasheet: boolean;
  acVoltage: number | null; phases: 1 | 3;
  /**
   * Where it connects, derived from the chosen side and the project's inverter: the one thing drawings and
   * quantities may follow. null: DC side chosen and no hybrid inverter is there, so there is no connection.
   */
  bus: "panel-ac" | "inverter-dc" | null;
  source: string; priceIdr: number | null;
  /** One cabinet, mm; null until the datasheet's size is typed. */ size: { w: number; d: number; h: number | null } | null;
  /** Free space around the cabinets as the datasheet asks, mm; null: none typed. */ clear: { front: number; side: number; back: number } | null;
}
const PF = 0.98; // same as the inverter current in electrical.ts when a datasheet gives none

/** The one battery of a layout, or null while there is none or its size is not typed. */
export function batteryOf(layout: unknown, site?: Pick<SiteAc, "hybrid"> | null): Battery | null {
  const d = designedBattery(layout), u = d?.unit;
  if (!d || !u || !(u.kwh! > 0) || !(u.dischargeKw! > 0) || !(d.count >= 1)) return null;
  const n = Math.round(d.count), powerKw = u.dischargeKw! * n, ac = d.coupling === "ac";
  const amps = !ac ? null : u.acCurrentA ? u.acCurrentA * n : u.acVoltage ? (powerKw * 1000) / ((u.phases === 3 ? Math.sqrt(3) : 1) * u.acVoltage * PF) : null;
  return {
    name: u.name.trim() || "Baterai", count: n, coupling: d.coupling, goal: d.goal, powerKw, chargeKw: (u.chargeKw ?? u.dischargeKw!) * n,
    capacityKwh: u.kwh! * n, usableKwh: usableOf(d, n),
    acCurrentA: amps, currentFromDatasheet: ac && !!u.acCurrentA, acVoltage: ac ? u.acVoltage : null, phases: u.phases, bus: ac ? "panel-ac" : site?.hybrid ? "inverter-dc" : null, source: sourceText(u.source), priceIdr: u.priceIdr,
    size: u.widthMm && u.depthMm ? { w: u.widthMm, d: u.depthMm, h: u.heightMm } : null,
    clear: u.clearFrontMm || u.clearSideMm || u.clearBackMm ? { front: u.clearFrontMm ?? 0, side: u.clearSideMm ?? 0, back: u.clearBackMm ?? 0 } : null,
  };
}

/** What the engine may take out of `count` cabinets: the charge window above both its floor and the held reserve. */
export const usableOf = (d: BatteryDesign, count: number): number =>
  ((d.unit.kwh ?? 0) * count * Math.max(0, (d.unit.socMax ?? DEFAULTS.socMax) - Math.max(d.unit.socMin ?? DEFAULTS.socMin, d.reservePct ?? 0))) / 100;

/** What still has to be typed, or asked again, before the engine can run. Each entry is one plain sentence. */
export function missingBattery(d: BatteryDesign): string[] {
  const u = d.unit, out: string[] = [], ask = (bad: boolean, question: string) => { if (bad) out.push(question); };
  const fill = (empty: boolean, what: string) => ask(empty, `Isi ${what}`);
  fill(u.kwh === null, "kapasitas per unit (kWh)");
  fill(u.chargeKw === null, "daya isi (kW)");
  fill(u.dischargeKw === null, "daya lepas (kW)");
  fill(!sourceText(u.source), "sumber angka (datasheet)");
  fill(d.goal === "backup" && !d.reservePct, "cadangan yang ditahan (%)");
  fill(d.goal === "peak" && d.target.mode !== "auto" && !d.target.value, "target puncak");
  if (u.kwh !== null) ask(!(u.kwh > 0 && u.kwh <= 10000), `Kapasitas ${num(u.kwh, 1)} kWh per unit tidak wajar. Apakah tertulis dalam Wh, atau untuk seluruh rangkaian?`);
  for (const [label, kw] of [["Daya isi", u.chargeKw], ["Daya lepas", u.dischargeKw]] as const)
    if (kw !== null) ask(!(kw > 0) || (u.kwh! > 0 && kw > 4 * u.kwh!), `${label} ${num(kw, 1)} kW tidak cocok dengan kapasitas ${num(u.kwh, 1)} kWh. Apakah angkanya benar, dan dalam kW?`);
  if (u.rtePct !== null) ask(!(u.rtePct >= 50 && u.rtePct <= 100), `Efisiensi ${num(u.rtePct, 2)} % tidak wajar. Apakah maksudnya persen, misalnya 91?`);
  const min = u.socMin ?? DEFAULTS.socMin, max = u.socMax ?? DEFAULTS.socMax;
  ask(!(min >= 0 && max <= 100 && min < max), "Apakah batas isi bawah sudah di bawah batas atas, keduanya antara 0 dan 100 %?");
  if (d.reservePct !== null) ask(!(d.reservePct >= 0 && d.reservePct < max), `Cadangan ${num(d.reservePct)} % tidak menyisakan isi untuk dipakai. Berapa yang benar-benar perlu ditahan?`);
  if (u.priceIdr !== null) ask(!(u.priceIdr >= 1e6), `Harga ${rupiah(u.priceIdr)} per unit terlalu kecil atau minus. Apakah ditulis dalam rupiah penuh?`);
  if (d.replaceIdr !== null && d.replaceIdr >= 0) ask(d.replaceIdr < 1e6, `Biaya ganti ${rupiah(d.replaceIdr)} terlalu kecil. Berapa harganya, dalam rupiah penuh?`);
  if (d.kFactor != null) ask(!(d.kFactor >= K_RANGE[0] && d.kFactor <= K_RANGE[1]), `Faktor K ${num(d.kFactor, 2)} di luar rentang PLN, ${num(K_RANGE[0], 1)} sampai ${num(K_RANGE[1], 0)}. Berapa yang tertulis?`);
  if (d.kFactor != null) fill(!sourceText(d.kSource), "sumber faktor K");
  for (const [label, v] of [["Biaya pemasangan", d.installIdr], ["Biaya ganti", d.replaceIdr], ["O&M baterai", d.omIdr], ["Biaya beban", d.demandIdrPerKva], ["Cadangan aman", d.marginPct]] as const)
    if (v !== null) ask(!(v >= 0), `${label} tidak boleh minus. Berapa angkanya?`);
  return out;
}

/** The K a person typed with its source, when it is one PLN may set. */
export const typedK = (d: BatteryDesign): number | null => (d.kFactor && d.kFactor >= K_RANGE[0] && d.kFactor <= K_RANGE[1] && sourceText(d.kSource) ? d.kFactor : null);
/** Whether this customer's peak-hour price hangs on K. */
export const onK = (bill: Bill): boolean => tariffRow(bill.tariff, bill.kva)?.wbp === "k";
export const needsK = (d: BatteryDesign, bill: Bill): boolean => onK(bill) && typedK(d) === null;

/** Said next to every battery saving while K is in it. */
export function kNote(d: BatteryDesign, bill: Bill, row?: StudyRow): string {
  if (!onK(bill)) return "";
  const k = typedK(d);
  if (k !== null) return `K ${num(k, 2)} menurut ${sourceText(d.kSource)}`;
  const at = (row?.kEnds ?? []).map((e) => e.battery).sort((a, b) => a - b);
  return `K ${num(K_DEFAULT, 1)} anggapan, PLN menetapkan ${num(K_RANGE[0], 1)} sampai ${num(K_RANGE[1], 0)}${at.length === 2 ? `: hemat baterai ${rupiah(at[0])} sampai ${rupiah(at[1])}` : ""}`;
}

/** Tariff groups billed with a peak-hour price (Permen ESDM 7/2024: WBP = K x LWBP). */
export const hasWbp = (golongan: string | null | undefined): boolean => /^(S-2|I-2|B-3|I-3|P-2)\b/i.test(golongan ?? "");

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const dayOfYear = (month: number, day: number): number => DAYS.slice(0, month - 1).reduce((a, b) => a + b, 0) + day - 1;
export function dateOfDay(i: number): { month: number; day: number } {
  let m = 0, d = i;
  while (m < 11 && d >= DAYS[m]) d -= DAYS[m++];
  return { month: m + 1, day: d + 1 };
}
/**
 * Hours of the year the grid is off, as the engine counts them: its rows, numbered from 1. Row 0 is the
 * weather's first UTC hour, so local hour L is row L - offsetH.
 */
export function outageHours(o: BatteryDesign["outage"], offsetH: number): number[] {
  const m = o && /^(\d{1,2})-(\d{1,2})$/.exec(o.date);
  if (!o || !m) return [];
  const first = dayOfYear(Number(m[1]), Number(m[2])) * 24 + o.hour;
  return Array.from({ length: Math.min(168, Math.max(0, Math.round(o.hours))) }, (_, i) => ((first + i - Math.round(offsetH) + 8760) % 8760) + 1).sort((a, b) => a - b);
}

/** `blackout`: the run that only asks what is served while the grid is off. Bill runs never carry it. */
export function toSystem(d: BatteryDesign, count: number, offsetH: number, blackout = false): BatterySystem {
  const u = d.unit, n = Math.max(1, Math.round(count));
  const socMin = u.socMin ?? DEFAULTS.socMin, socMax = u.socMax ?? DEFAULTS.socMax, side = Math.sqrt((u.rtePct ?? DEFAULTS.rtePct) / 100) * 100;
  return {
    chemistry: u.chemistry, capacity_kwh: u.kwh! * n, soc_min_pct: socMin, soc_max_pct: socMax, initial_soc_pct: Math.min(socMax, Math.max(socMin, 20)),
    charge_power_kw: u.chargeKw! * n, discharge_power_kw: u.dischargeKw! * n, charge_efficiency_pct: side, discharge_efficiency_pct: side,
    aux_load_kw: 0, self_discharge_pct_per_day: 0, eol_capacity_pct: 70, topology: d.coupling === "dc" ? "hybrid" : "ac_coupled", sku_id: u.skuId ?? null,
    dispatch: {
      strategy: d.goal === "peak" ? "peak_shaving" : d.goal === "self" && d.wbpOnly ? "wbp_shift" : "self_consumption",
      cyclic_soc: false, allow_grid_charge: false, backup_reserve_pct: d.reservePct ?? 0, outage_hours: blackout && d.goal === "backup" ? outageHours(d.outage, offsetH) : [],
      peak_shaving: {
        mode: d.goal === "peak" && d.target.mode !== "auto" ? "target" : "look_behind",
        targets: d.goal === "peak" && d.target.mode !== "auto" && d.target.value
          ? Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...(d.target.mode === "pct" ? { target_pct: 100 - d.target.value! } : { target_kw: d.target.value! }) })) : [],
        avoided_power_addition_cost_idr_per_kw: 0, avoided_power_addition_cost_verified: false,
      },
    },
  };
}

// ---------------- what the engine answered ----------------
export interface MonthPeak { month: number; before: number; after: number; target: number | null; failed: number }
export interface StudyRow {
  count: number; simId: string; usableKwh: number;
  billIdr: number; /** PV used directly plus everything the battery delivered, grid charged too. */ selfKwh: number; /** null when the engine's figure cannot be trusted. */ exportKwh: number | null; lossKwh: number;

  months: MonthPeak[]; failed: PeakDayFailure[]; capacityPct: number[]; eolYear: number | null;
  /** Load the grid and battery could not serve while the grid was off, and what the battery did serve. From a run of its own: a blackout never enters a bill. */ unservedKwh: number; backedKwh: number;
  /** Monthly peaks again with the capacity left at end of life. Only computed when a connection upgrade is being weighed. */ eol?: MonthPeak[];
  /** The savings again at the two ends of the K range, for a class whose K nobody typed. */ kEnds?: Array<{ k: number; battery: number; pv: number }>;
}
export interface Study {
  key: string; ranAt: string; engine: string; minutes: number | null; warnings: string[];
  /** The same project without a battery. */ base: { simId: string; billIdr: number; selfKwh: number; exportKwh: number; savingIdr: number; pvKwh: number; /** What the engine already says about the PV alone. */ warnings?: string[] };
  rows: StudyRow[];
  /** Highest gross load of each month, kW, from the load file at its own resolution. */ loadPeakKw?: number[];
  /** The tariff schedules the engine priced these bills with, and whether any bill charged reactive energy. */ rates?: EngineRates[]; kvarh?: boolean;
}

/** The customer's tariff and connection as they stand now, whatever the last Hitung used. */
export interface Bill { tariff: string; kva: number }
export interface Run {
  simulation_id: string; design_key?: string; condition_set_id?: string | null;
  input?: Record<string, any> | null; circuit_auto?: { circuit?: unknown } | null; output?: unknown;
}
/** What a person typed for Hitung wins over the Kalkulator daya, as everywhere else; the old run's value is the last resort. */
export function billNow(typed: Record<string, any> | null | undefined, calculator: { tariffGroup?: string; installedKva?: number } | null | undefined, run: Run | null): Bill {
  const group = typed?.pln_tariff_code?.trim() || calculator?.tariffGroup?.trim() || "";
  return {
    tariff: group ? tariffCode(group) : (run?.input?.pln_tariff_code ?? ""),
    kva: Number(typed?.contracted_power_kva) || (calculator?.installedKva ?? 0) || Number(run?.input?.contracted_power_kva) || 0,
  };
}
/** The input every bill run is made from. The roof scene is added by the run itself, from the layout behind `design_key`. */
export function requestInput(run: Run, bill: Bill): Record<string, any> {
  const { scene: _scene, obstacles: _obstacles, bom_items: _bom, ...input } = run.input ?? {};
  return { ...input, pln_tariff_code: bill.tariff, contracted_power_kva: bill.kva, ...(run.circuit_auto?.circuit ? { circuit: run.circuit_auto.circuit } : {}) };
}
/** The year that says which days of the load were weekdays: the file's own, else the one typed. Never guessed. */
export const loadYearOf = (file: number | null | undefined, d: BatteryDesign | null): number | null => file ?? d?.loadYear ?? null;
/** The engine build that made a result: a result from another build is never mixed with this one. */
export const buildOf = (run: Run | null): string => String((run?.output as { engine_build?: string } | null)?.engine_build ?? "");
/**
 * Changes when anything changes that the sizes were computed from, so an answer can only be read under the inputs
 * that produced it. It hashes the request itself, so a new input cannot be forgotten. Money is not kept, so prices
 * and the number of units are not in it.
 */
export function studyKey(d: BatteryDesign, run: Run, loadId: string, bill: Bill, year: number | null): string {
  const s = toSystem({ ...d, unit: { ...d.unit, kwh: d.unit.kwh ?? 0, chargeKw: d.unit.chargeKw ?? 0, dischargeKw: d.unit.dischargeKw ?? 0 } }, 1, 0, true);
  // 5: engines that did not know calendar_year made the earlier ones. 6: so did engines that charged a full battery.
  // 7: the schedules used were not kept, so they could not be checked.
  return hashOf(JSON.stringify([7 /* method of a kept study */, run.simulation_id, buildOf(run), run.design_key ?? "", run.condition_set_id ?? "", requestInput(run, bill), loadId, year, { ...s, sku_id: null }, typedK(d)]));
}
/** Sizes to try: a spread around the usual counts, and the chosen one. */
export const sweepCounts = (chosen: number): number[] => [...new Set([1, 2, 3, 4, 6, Math.max(1, Math.round(chosen))])].sort((a, b) => a - b);

export function rowOf(count: number, out: any): StudyRow {
  const b = out.battery, p = out.peak_shaving ?? b?.peak_shaving;
  return {
    count, simId: out.simulation_id, usableKwh: b.usable_kwh,
    billIdr: out.post_solar_annual_pln_bill_idr, selfKwh: out.annual_self_consumed_kwh, exportKwh: out.annual_grid_export_kwh,
    lossKwh: Math.max(0, b.annual_charge_kwh - b.annual_discharge_kwh),
    months: (p?.monthly ?? []).map((m: any) => ({ month: m.month, before: m.peak_before_kw, after: m.peak_after_kw, target: m.target_kw ?? null, failed: m.failed_days.length })),
    failed: (p?.monthly ?? []).flatMap((m: any) => m.failed_days),
    capacityPct: (b.degradation?.years ?? []).map((y: any) => y.capacity_pct), eolYear: b.eol_year ?? null,
    unservedKwh: b.annual_unserved_load_kwh ?? 0, backedKwh: b.annual_backup_avoided_unserved_kwh ?? 0,
  };
}

/** Largest monthly peak of the year, before and after. */
export const yearPeak = (r: StudyRow): { before: number; after: number; cut: number } | null => {
  if (!r.months.length) return null;
  const before = Math.max(...r.months.map((m) => m.before)), after = Math.max(...r.months.map((m) => m.after));
  return { before, after, cut: before - after };
};

export interface Saving {
  /** Difference of the engine's two bills, PV alone minus PV with battery. */ energy: number;
  /** The charge a person typed, times the peaks cut. null: none typed, no source for it, or the goal has no peak report. */ demand: number | null; total: number;
}
export function savingOf(r: StudyRow, base: Study["base"], demandIdrPerKva: number | null, source: string): Saving {
  const energy = base.billIdr - r.billIdr;
  const demand = demandIdrPerKva && sourceText(source) && r.months.length ? r.months.reduce((a, m) => a + (m.before - m.after) * demandIdrPerKva, 0) : null;
  return { energy, demand, total: energy + (demand ?? 0) };
}

export const capexOf = (d: BatteryDesign, count: number): number | null => (d.unit.priceIdr ? d.unit.priceIdr * count + (d.installIdr ?? 0) : null);

/** A meter year with every hour measured. With less, the other hours are a repeated pattern and no yearly figure is firm. */
export const GAP_HOURS = 48;
export const fullYear = (hours: number): boolean => hours >= 8760 - GAP_HOURS;
export const periodText = (hours: number): string =>
  hours >= 8760 ? "data beban terukur setahun penuh" : fullYear(hours) ? `data beban terukur setahun, ${num(8760 - hours)} jam yang kosong diisi dari hari dan jam yang sama (batas ${GAP_HOURS} jam)` : `data beban terukur ${num(hours)} jam (sekitar ${num(hours / 24)} hari), sisanya diisi dari pola yang sama`;

export interface Money { paybackYears: number | null; npv: number; years: Array<{ year: number; saving: number; cost: number; cumulative: number }> }
/**
 * An estimate from one computed year: the saving rises with the tariff and falls with the capacity the engine expects
 * to be left, and stops at the end of the battery's life. Payback counts only if the total stays positive after it.
 */
export function money(yearOne: number, capex: number, a: { escalationPct: number; discountRatePct: number; lifetimeYears: number }, life: { capacityPct: number[]; eolYear: number | null }, replace: { year: number | null; idr: number | null }, omIdr: number | null): Money {
  let cumulative = -capex, npv = -capex, payback: number | null = null;
  const years = [];
  for (let y = 1; y <= a.lifetimeYears; y++) {
    // A replacement brings the capacity back to new.
    const age = replace.year && y > replace.year ? y - replace.year : y, rise = (1 + a.escalationPct / 100) ** (y - 1);
    const dead = life.eolYear !== null && age > life.eolYear;
    const left = life.capacityPct.length ? (life.capacityPct[Math.min(age, life.capacityPct.length) - 1] ?? 100) / 100 : 1;
    const saving = dead ? 0 : yearOne * rise * left, cost = (replace.year === y ? replace.idr ?? 0 : 0) + (dead ? 0 : (omIdr ?? 0) * rise);
    const before = cumulative;
    cumulative += saving - cost;
    npv += (saving - cost) / (1 + a.discountRatePct / 100) ** y;
    if (cumulative < 0) payback = null;
    else if (before < 0) payback = y - 1 + -before / (cumulative - before);
    years.push({ year: y, saving, cost, cumulative });
  }
  return { paybackYears: payback, npv, years };
}
/** The money of one size, or the one thing that is missing for it. */
export function moneyOf(d: BatteryDesign, row: StudyRow, yearOne: number, capex: number | null, assume: Situation["assume"], measured: number): { money: Money; gap: null } | { money: null; gap: string } {
  const gap = (why: string) => ({ money: null, gap: why });
  if (capex === null) return gap("harga per unit belum diisi");
  if (!fullYear(measured)) return gap("data beban belum setahun penuh");
  if (d.replaceYear && d.replaceIdr === null) return gap(`biaya ganti di tahun ke-${d.replaceYear} belum diisi`);
  if (!d.replaceYear && d.replaceIdr !== null) return gap("tahun ganti baterai belum diisi");
  if (d.replaceYear && !sourceText(d.replaceSource)) return gap("sumber biaya ganti belum diisi");
  if (!assume) return gap("asumsi Ekonomi belum terbaca");
  return { money: money(yearOne, capex, assume, row, { year: d.replaceYear, idr: d.replaceIdr }, d.omIdr), gap: null };
}
const typedIn = (m: { saving?: Saving }) => (m.saving && m.saving.demand !== null ? ", termasuk biaya beban yang Anda isi" : "");
export function paybackText(m: { money: Money | null; gap: string | null; saving?: Saving }, row: StudyRow, replaced: boolean): string {
  if (!m.money) return `belum bisa dihitung: ${m.gap}`;
  if (m.money.paybackYears !== null) return `sekitar ${num(m.money.paybackYears, 1)} tahun${typedIn(m)}`;
  return `${row.eolYear !== null && !replaced ? `tidak kembali sebelum umur baterai habis (tahun ke-${row.eolYear})` : "tidak kembali dalam umur sistem"}${typedIn(m)}`;
}
export const npvText = (r: { money: Money | null; gap: string | null; saving?: Saving }): string => (r.money ? `${rupiah(r.money.npv)}${typedIn(r)}` : `belum bisa dihitung: ${r.gap}`);
export const lifeText = (row: StudyRow): string =>
  row.eolYear === null ? "kapasitas belum sampai batas akhir umur dalam umur sistem" : `kapasitas habis umur di tahun ke-${row.eolYear}; sesudahnya hemat tidak dihitung`;

// ---------------- the PLN connection the battery might make unnecessary ----------------
export type FeeBand = "tr100" | "tr200" | "tm" | "tt";
/** Permen ESDM 27/2017, Lampiran I, biaya penyambungan for new connections and tambah daya, Rp per VA. */
export const FEES: ReadonlyArray<{ id: FeeBand; label: string; idr: number; over?: number; upTo?: number }> = [
  { id: "tr100", label: "Tegangan rendah, di atas 2.200 VA sampai 100 kVA", idr: 969, over: 2.2, upTo: 100 },
  { id: "tr200", label: "Tegangan rendah, di atas 100 sampai 200 kVA", idr: 775, over: 100, upTo: 200 },
  { id: "tm", label: "Tegangan menengah", idr: 631 },
  { id: "tt", label: "Tegangan tinggi", idr: 535 },
];
/** Our own head room, not a rule: shown beside the figure and editable. */
export const UPGRADE_MARGIN_PCT = 10;
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export type Upgrade =
  | { state: "off" }
  | { state: "data"; why: string }
  | { state: "no"; why: string; fits?: true }
  /** Conditional on the battery working at every peak, so never part of saving, payback or NPV. */
  | { state: "potential"; idr: number; fromKva: number; toKva: number; planKva: number; /** Without the battery, with the sun. */ withoutKva: number; /** Without battery and sun. */ bareKva: number; marginPct: number; feeIdrPerVa: number; source: string };

/** The fee that might not be paid: the measured peaks stay inside the present connection, with the margin, also with the battery at end of life. */
export function upgradeOf(d: BatteryDesign, row: StudyRow, presentKva: number | null, seen: { hours: number; minutes: number | null; loadPeakKw?: number[] }): Upgrade {
  const plan = d.upgradeKva;
  if (!plan || d.goal !== "peak") return { state: "off" };
  const need = (why: string): Upgrade => ({ state: "data", why });
  if (row.months.length < 12) return need("puncak bulanan dari mesin hitung");
  // A missed hour could be the peak itself, so no allowance here.
  if (seen.hours < 8760 || !(seen.minutes !== null && seen.minutes <= 15)) return need("butuh data beban 15 menit yang terukur setahun penuh");
  if (!presentKva) return need("daya tersambung sekarang (Kalkulator daya)");
  if (plan <= presentKva) return { state: "no", why: `rencana ${num(plan)} kVA tidak lebih besar dari daya sekarang ${num(presentKva)} kVA` };
  const pf = d.powerFactor;
  if (!pf || pf <= 0 || pf > 1) return need("faktor daya pelanggan");
  const band = FEES.find((f) => f.id === d.feeBand), fee = d.feeBand === "own" ? d.feeIdrPerVa : band?.idr;
  if (!fee) return need("tarif biaya penyambungan per VA");
  if (d.feeBand === "own" && !sourceText(d.feeSource)) return need("sumber tarif biaya penyambungan");
  if (!row.eol || row.eol.length < 12) return need("hitungan pada kapasitas akhir umur baterai");
  const loads = seen.loadPeakKw;
  if (!loads || loads.length < 12) return need("puncak beban bulanan dari berkas 15 menit");
  // The battery gives kW only, so the load keeps all its kVAr. Each month's highest kW and highest kVAr are taken together:
  // at least as high as any single 15 minutes, including a sunny one with little kW and much kVAr.
  const kvar = (month: number) => loads[month - 1] * Math.tan(Math.acos(pf));
  const kva = (kw: number, month: number) => Math.hypot(kw, kvar(month));
  const without = Math.max(...row.months.map((m) => kva(m.before, m.month))), bare = Math.max(...loads) / pf;
  // Real kVA of any step is at least its kW over the power factor, and at most the sum taken above.
  const low = Math.max(...row.months.map((m) => m.before)) / pf;
  if (without <= presentKva) return { state: "no", fits: true, why: `dengan PLTS tanpa baterai pun puncak terukur muat dalam ${num(presentKva)} kVA, jadi bukan baterai yang menghindarkannya` };
  const margin = d.marginPct ?? UPGRADE_MARGIN_PCT;
  for (const [months, when] of [[row.months, "baterai baru"], [row.eol, "kapasitas akhir umur"]] as const) {
    const over = months.filter((m) => kva(m.after, m.month) * (1 + margin / 100) > presentKva);
    if (over.length) return { state: "no", why: `dengan ${when}, puncak ditambah cadangan ${num(margin)} % melewati ${num(presentKva)} kVA di ${over.length === 12 ? "semua bulan" : over.map((m) => MONTHS[m.month - 1]).join(", ")} (bisa sampai ${num(Math.max(...over.map((m) => kva(m.after, m.month))))} kVA sebelum cadangan; baterai tidak dianggap memberi kVAr)` };
  }
  if (low <= presentKva) return need(`tanpa baterai, daya semu puncak antara ${num(low)} dan ${num(without)} kVA (angka atas menjumlahkan kW dan kVAr yang mungkin dari jam berbeda), jadi belum pasti sambungan sekarang tidak cukup. Perlu data kVAr per jam`);
  // Never more than the measured peak surely asks for, whatever was planned.
  const to = Math.min(plan, Math.ceil(low));
  if (band && ((band.over && to <= band.over) || (band.upTo && to > band.upTo))) return need(`tarif yang dipilih tidak berlaku untuk ${num(to)} kVA`);
  return { state: "potential", idr: (to - presentKva) * 1000 * fee, fromKva: presentKva, toKva: to, planKva: plan, withoutKva: without, bareKva: bare, marginPct: margin, feeIdrPerVa: fee, source: d.feeBand === "own" ? d.feeSource.trim() : "Permen ESDM 27/2017, Lampiran I" };
}
/** Said every time the figure is shown. */
export const upgradeRisk = (u: Upgrade): string =>
  u.state === "potential" ? `Kalau baterai tidak bisa dipakai satu kali saja saat beban puncak (rusak, dirawat, atau isinya habis), tarikan bisa sampai ${num(u.withoutKva)} kVA saat ada matahari (puncak tanpa baterai ini sudah dikurangi PLTS) dan ${num(u.bareKva)} kVA tanpa matahari, di atas daya ${num(u.fromKva)} kVA, sehingga pembatas PLN bisa memutus listrik.` : "";
export const upgradeText = (u: Upgrade): string =>
  u.state === "potential" ? `potensi, bersyarat: ${rupiah(u.idr)} (${num(u.fromKva)} ke ${num(u.toKva)} kVA${u.planKva > u.toKva ? `, dibatasi kebutuhan terukur, bukan rencana ${num(u.planKva)} kVA` : ""}, ${rupiah(u.feeIdrPerVa)} per VA, ${u.source}, cadangan ${num(u.marginPct)} %). Tidak masuk hemat, balik modal atau NPV. ${upgradeRisk(u)}`
    : u.state === "off" ? "" : u.state === "data" ? `data kurang: ${u.why}` : `${u.fits ? "bukan berkat baterai" : "tidak bisa dihindari"}: ${u.why}`;

// ---------------- what the engine wants the reader to know ----------------
const WARNINGS: Record<string, string> = {
  TARIFF_VALUE_UNVERIFIED: "Sebagian angka tarif PLN di mesin hitung belum dicocokkan dengan dokumen resminya.",
  WBP_WEEKEND_RULE_UNVERIFIED: "Belum dipastikan apakah jam WBP juga berlaku di akhir pekan dan hari libur. Hemat dari jam WBP bisa berbeda.",
  PEAK_TARGET_INFEASIBLE: "Target puncak tidak terjaga di sebagian hari.",
  PEAK_TARGET_MISSING: "Ada bulan yang tidak punya target puncak.",
  PEAK_KVA_FROM_KW: "Biaya beban di mesin hitung membaca kW sebagai kVA.",
  PEAK_POWER_FACTOR_NOT_SET: "Faktor daya tidak dikirim, jadi daya tersambung tidak dibaca sebagai batas yang tepat.",
  PEAK_ASSUMED_CONTRACTED: "Beban puncak dianggap sama dengan daya tersambung.",
  PEAK_ADDITION_COST_UNVERIFIED: "Biaya tambah daya di mesin hitung belum diverifikasi.",
  PEAK_SHADING_HYBRID_USES_AC_PATH: "Pemangkasan puncak dengan inverter hybrid dihitung seperti sambungan AC.",
  BESS_HYBRID_PORT_NOT_MODELED: "Jalur DC baterai tidak dimodelkan; energi dihitung seperti sambungan AC.",
  BESS_BACKUP_TOPOLOGY_NOT_SUPPORTED: "Sambungan ini belum tentu bisa memasok saat PLN padam. Pastikan inverternya bisa membentuk jaringan sendiri.",
  BESS_BATTERY_TO_AC_EFFICIENCY_MISSING: "Efisiensi dari baterai ke sisi AC tidak diketahui.",
  BESS_CALENDAR_TEMP_FROM_AMBIENT: "Penuaan baterai dihitung dari suhu udara luar, bukan suhu ruang baterai.",
  BESS_CAPACITY_OUTSIDE_HELIOSCOPE_RANGE: "Kapasitas di luar rentang ukuran yang biasa dimodelkan. Periksa lagi angkanya.",
  BESS_CYCLIC_SOC_NOT_MET: "Isi baterai di akhir tahun tidak sama dengan di awal.",
  BESS_CYCLIC_WITH_OUTAGE_SCHEDULE: "Jadwal padam membuat isi akhir tahun tidak bisa disamakan dengan isi awal.",
  BESS_ARBITRAGE_BELOW_LP_80PCT: "Jadwal isi dan lepas ini mencapai kurang dari 80 % hasil pembanding mesin hitung.",
  K_WBP_ASSUMED: "Faktor K tarif WBP dianggap 1,5; PLN menetapkannya antara 1,4 dan 2.",
  BESS_GRID_CHARGE_UTILITY_VERIFY: "Pengisian dari jaringan PLN perlu dicek izinnya ke PLN.",
  LOAD_CALENDAR_YEAR_MISSING: "Tahun data beban tidak dikirim, jadi akhir pekan untuk jam WBP tidak sesuai kalender datanya.",
  KVARH_ASSUMED_ZERO: "Tidak ada data kVArh, jadi dianggap nol.",
  LOAD_SHAPE_UNSOURCED: "Bentuk beban yang dipakai tidak punya sumber.",
};
/** Plain sentences for the engine's codes. A code without one is still said, by name; those the PV alone already had are counted in one line. */
export function warningTexts(codes: string[], pv: string[] = []): string[] {
  const known: string[] = [], other: string[] = [];
  for (const c of codes) {
    const eol = /^BESS_EOL_REACHED_YEAR_(\d+)$/.exec(c);
    if (eol) known.push(`Baterai sampai batas akhir umur di tahun ke-${eol[1]}.`);
    else if (WARNINGS[c]) known.push(WARNINGS[c]);
    else other.push(c);
  }
  const mine = other.filter((c) => !pv.includes(c)), theirs = other.length - mine.length;
  if (theirs) known.push(`Ada ${theirs} catatan mesin hitung tentang hitungan PLTS, di luar baterai. Lihat di Perhitungan.`);
  if (mine.length) known.push(`Mesin hitung juga memberi catatan lain (${mine.join(", ")}). Tanyakan artinya sebelum memakai angkanya.`);
  return [...new Set(known)];
}
/** Said wherever a bill from the engine is shown. */
export const BILL_LEAVES_OUT = "Tagihan dari mesin hitung tidak memuat biaya kVArh, PPJ dan pajak lain.";

// ---------------- one day of the year ----------------
export interface DayHour { /** The hour had both directions, so only their difference is shown. */ netted: boolean; hour: number; load: number; before: number; after: number; sun: number; charge: number; discharge: number; soc: number; sunToLoad: number; sunToBattery: number; gridToBattery: number; batteryToLoad: number; gridToLoad: number; export: number }
/** The 24 hours of day `day` (0..364) from the engine's hourly series. "Before" is the grid draw with sun and no battery. */
export function toLocalClock(h: Record<string, number[]>): Record<string, number[]> {
  const n = h.hour?.length ?? 0, at = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) at[dayOfYear(h.month[i], h.day[i]) * 24 + h.hour[i]] = i;
  return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Array.isArray(v) && v.length === n ? at.map((i) => v[i]) : v]));
}
/** One day of the series, which must already be on the local clock. */
export function dayOf(h: Record<string, number[]>, day: number): DayHour[] {
  const v = (k: string, i: number) => h[k]?.[i] ?? 0;
  return Array.from({ length: 24 }, (_, k) => {
    const i = day * 24 + k, load = v("load_power", i), direct = v("pv_to_load_power", i), discharge = v("bess_discharge_power", i);
    const charge = v("bess_charge_power", i), gridCharge = Math.min(v("grid_to_batt_power", i), charge), sunCharge = Math.min(v("pv_to_batt_power", i), charge - gridCharge);
    // An hourly average can hold 15 minutes of charging and 15 of discharging. Drawn together they would look
    // simultaneous, so the smaller side is netted off and goes to the building directly from where it came.
    const both = Math.min(charge, discharge), net = both > 0.05 ? both : 0, fromSun = net && charge ? (net * sunCharge) / charge : 0, fromGrid = net && charge ? (net * gridCharge) / charge : 0;
    return {
      netted: net > 0, hour: k, load, before: Math.max(0, load - direct), after: v("grid_import_power", i), sun: direct + sunCharge + v("pv_export_power", i),
      charge: charge - net, discharge: discharge - net, soc: v("soc_pct", i),
      sunToLoad: direct + fromSun, sunToBattery: sunCharge - fromSun, gridToBattery: gridCharge - fromGrid, batteryToLoad: Math.max(0, v("batt_to_load_power", i) - net), gridToLoad: v("grid_to_load_power", i) + fromGrid, export: v("pv_export_power", i),
    };
  });
}
/** The day whose grid draw stays highest with the battery, and the day nearest the average draw. */
export function pickDays(h: Record<string, number[]>): { worst: number; average: number } {
  const grid = h.grid_import_power ?? [], days = Array.from({ length: Math.floor(grid.length / 24) }, (_, d) => grid.slice(d * 24, d * 24 + 24));
  if (!days.length) return { worst: 0, average: 0 };
  const sum = days.map((x) => x.reduce((a, b) => a + b, 0)), mean = sum.reduce((a, b) => a + b, 0) / sum.length, top = days.map((x) => Math.max(...x));
  const by = (score: (i: number) => number) => days.reduce((best, _, i) => (score(i) > score(best) ? i : best), 0);
  // Days held at the same ceiling: the one that asked most of the battery is the harder one.
  const out = h.bess_discharge_power ?? [], work = days.map((_, i) => out.slice(i * 24, i * 24 + 24).reduce((a, b) => a + b, 0));
  return { worst: by((i) => Math.round(top[i]) * 1e6 + work[i]), average: by((i) => -Math.abs(sum[i] - mean)) };
}

// ---------------- what may be connected to what ----------------
export interface SiteAc { inverter: string; hybrid: boolean; /** null while no inverter is known. */ volts: number | null; phases: 1 | 3 | null }
export const siteAc = (inv: { model: string; type?: string; acVoltage?: string } | null | undefined): SiteAc => {
  const volts = /(\d{3,4})\s*V/i.exec(inv?.acVoltage ?? "");
  return { inverter: inv?.model ?? "", hybrid: inv?.type === "Hybrid / Storage Inverter", volts: volts ? Number(volts[1]) : null, phases: inv?.acVoltage ? (inv.acVoltage.includes("1-Ph") ? 1 : 3) : null };
};
/** Why the DC side is not on offer, or null when it is. */
export const dcRefused = (site: SiteAc): string | null => (site.hybrid ? null : site.inverter ? `Inverter proyek (${site.inverter}) bukan inverter hybrid, jadi baterai tidak bisa masuk sisi DC.` : "Belum ada inverter hybrid di proyek ini.");
/** Why this battery cannot be connected here. Empty: nothing typed rules it out. */
export function misfits(d: Pick<BatteryDesign, "coupling" | "unit">, site: SiteAc): string[] {
  if (d.coupling === "dc") { const why = dcRefused(site); return why ? [why] : []; }
  const out: string[] = [];
  if (site.phases === 1 && d.unit.phases === 3) out.push("Baterai 3 fasa tidak bisa dipasang di instalasi 1 fasa.");
  if (site.volts && d.unit.acVoltage && d.unit.phases === 3 && site.phases === 3 && Math.abs(d.unit.acVoltage - site.volts) / site.volts > 0.1)
    out.push(`Tegangan AC baterai ${d.unit.acVoltage} V tidak cocok dengan instalasi ${site.volts} V.`);
  return out;
}

// ---------------- the one answer every screen reads ----------------
export interface Ready { state: "ready"; design: BatteryDesign; study: Study; row: StudyRow; saving: Saving; upgrade: Upgrade; capex: number | null; money: Money | null; /** Why there is no money. */ gap: string | null; /** Hours of the load the meter really measured. */ measured: number; bill: Bill }
/** Only "ready" holds numbers, so nothing else can print one. */
export type BatteryResult =
  | { state: "none" }
  | { state: "incomplete"; why: string[] }
  | { state: "blocked"; on: "load" | "micro" | "account" | "calc" | "pr" | "tariff"; title: string }
  | { state: "pending"; step: string }
  | { state: "failed"; message: string }
  | Ready;

export interface Situation {
  design: BatteryDesign | null; site: SiteAc; micro: boolean; full: boolean;
  loadId: string | null; /** Hours of it the meter really measured. */ measured: number; /** The load file's own year. */ fileYear: number | null; /** The load file holds parts of two calendar years. */ twoYears?: boolean;
  run: Run | null; /** Why that run no longer fits the design. */ staleRun: string | null;
  /** A report PR set by hand that changes the energy. The engine takes no PR, so its bills would be of another system. */ manualPr?: number | null;
  /** Tariff and connection as they stand now. null: not read yet; "failed": could not be read. */ bill: Bill | "failed" | null;
  cached: { key: string; study: Study | null; step: string; error: string } | null;
  assume: { escalationPct: number; discountRatePct: number; lifetimeYears: number } | null;
}
/** An upgrade is only weighed on a peak study, and needs one more run at end-of-life capacity for the chosen size. */
export const needsEol = (d: BatteryDesign): boolean => d.goal === "peak" && !!d.upgradeKva;
export function batteryResult(s: Situation): BatteryResult {
  const d = s.design;
  if (!d) return { state: "none" };
  const why = [...misfits(d, s.site), ...missingBattery(d)];
  if (why.length) return { state: "incomplete", why };
  if (!s.loadId) return { state: "blocked", on: "load", title: "Data beban pelanggan belum ada" };
  if (s.micro) return { state: "blocked", on: "micro", title: "Baterai belum bisa dihitung untuk mikroinverter" };
  if (s.manualPr != null) return { state: "blocked", on: "pr", title: `PR laporan ditetapkan tangan ${num(s.manualPr, 1)} %, sedangkan mesin hitung belum bisa menghitung tagihan pada PR itu. Uang PLTS dan baterai tidak dicetak; kembalikan PR laporan ke hasil simulasi untuk menghitungnya` };
  if (!s.run || s.staleRun) return { state: "blocked", on: s.full ? "calc" : "account", title: s.staleRun ?? "Hitung belum dijalankan" };
  if (s.bill === "failed") return { state: "failed", message: "Data tagihan (Kalkulator daya) tidak terbaca dari server." };
  if (!s.bill) return { state: "pending", step: "Membaca data tagihan" };
  // The engine takes one year, which would put the weekends of the other part on the wrong days.
  if (s.twoYears && hasWbp(s.bill.tariff)) return { state: "incomplete", why: ["Data beban memuat dua tahun kalender, dan jam WBP butuh hari kerja yang benar. Unggah 12 bulan dari satu tahun kalender."] };
  const year = loadYearOf(s.fileYear, d);
  if (year === null && hasWbp(s.bill.tariff)) return { state: "incomplete", why: ["Isi tahun data beban. Berkasnya memuat dua tahun atau tahunnya belum tercatat, padahal tahun menentukan hari kerja dan akhir pekan untuk jam WBP."] };
  const c = s.cached && s.cached.key === studyKey(d, s.run, s.loadId, s.bill, year) ? s.cached : null;
  const row = c?.study?.rows.find((r) => r.count === Math.round(d.count));
  if (!c?.study || !row || (needsEol(d) && !row.eol) || (needsK(d, s.bill) && !row.kEnds)) {
    if (c?.error) return { state: "failed", message: c.error };
    return s.full ? { state: "pending", step: c?.step || "Menghitung" } : { state: "blocked", on: "account", title: "Akun ini belum punya mesin hitung penuh" };
  }
  // Money is printed only from schedules that say what the PLN table says. This check stays when both are up to date.
  const wrong = scheduleProblem(s.bill.tariff, s.bill.kva, c.study.rates ?? [], typedK(d) ?? K_DEFAULT, !!c.study.kvarh);
  if (wrong) return { state: "blocked", on: "tariff", title: `${wrong}. Uang baterai tidak dicetak` };
  const saving = savingOf(row, c.study.base, d.demandIdrPerKva, d.demandSource), capex = capexOf(d, row.count);
  const upgrade = upgradeOf(d, row, s.bill.kva || null, { hours: s.measured, minutes: c.study.minutes, loadPeakKw: c.study.loadPeakKw });
  return { state: "ready", design: d, study: c.study, row, saving, upgrade, capex, ...moneyOf(d, row, saving.total, capex, s.assume, s.measured), measured: s.measured, bill: s.bill };
}
/** The answer in a few sentences: what it does to the peak or the energy, then the money and why. */
export function verdict(r: Ready): string {
  const peak = yearPeak(r.row), fed = (r.row.selfKwh - r.study.base.selfKwh) / 1000, total = Math.round(r.saving.energy), demand = r.saving.demand, year = fullYear(r.measured);
  const g = r.bill.tariff ? `golongan ${r.bill.tariff}` : "golongan pelanggan ini", over = year ? "setahun" : "selama 12 bulan";
  let does: string;
  if (r.design.goal === "peak" && peak) {
    const fail = r.design.target.mode !== "auto" && r.row.failed.length ? `, tetapi target gagal di ${num(r.row.failed.length)} hari` : "";
    does = peak.cut > 0.5 ? `Puncak tertinggi turun dari ${num(peak.before)} menjadi ${num(peak.after)} kW${fail}.` : `Puncak tertinggi tidak turun (${num(peak.before)} kW).`;
  } else if (r.design.goal === "backup") does = r.design.outage ? `Pada padam yang dicoba, baterai melayani ${num(r.row.backedKwh, 1)} kWh${r.row.unservedKwh > 0.05 ? ` dan ${num(r.row.unservedKwh, 1)} kWh tidak terlayani` : ""}.` : "Cadangan ditahan; isi tanggal padam untuk mencobanya.";
  else does = `Baterai memasok ${num(fed, 1)} MWh ${over} ke gedung.`;
  if (r.design.goal !== "backup" && r.design.reservePct) does += ` ${num(r.design.reservePct)} % isi ditahan untuk cadangan.`;
  const noCharge = r.design.goal === "peak" && demand === null ? ` PLN tidak menagih puncak kW pada ${g}` : "";
  const first = year ? "di tahun pertama" : `dalam 12 bulan (perkiraan, ${periodText(r.measured)})`;
  const bill = total > 0 ? `Tagihan menurut mesin hitung turun ${rupiah(total)} ${first}.`
    : total < 0 ? `Menurut mesin hitung tagihan naik ${rupiah(-total)} ${over}, karena ada rugi isi dan lepas${noCharge ? ` dan${noCharge}` : ""}.`
      : `Menurut mesin hitung tagihan tidak berubah${noCharge ? `, karena${noCharge}` : ""}.`;
  const cash = demand === null ? bill : `${bill} Terpisah dari itu, biaya beban yang Anda isi (sumber: ${r.design.demandSource.trim()}) berkurang ${rupiah(demand)}.`;
  const once = r.upgrade.state === "potential" ? ` Ada potensi bersyarat tidak perlu tambah daya (${rupiah(r.upgrade.idr)}), di luar hemat dan balik modal.` : "";
  const unused = !r.design.demandIdrPerKva || demand !== null ? "" : !sourceText(r.design.demandSource) ? " Biaya beban yang Anda isi belum dihitung karena sumbernya kosong." : " Biaya beban tidak ikut dihitung pada tujuan ini.";
  const k = kNote(r.design, r.bill, r.row);
  return `${does} ${cash}${k ? ` ${k}.` : ""}${unused}${once}`;
}

/** The K behind the slide's figure, in English. */
function kSlide(r: Ready): Array<[string, string]> {
  if (!onK(r.bill)) return [];
  const k = typedK(r.design), at = (r.row.kEnds ?? []).map((e) => e.battery).sort((a, b) => a - b);
  return [["Peak-hour factor K", k !== null ? `${k} as entered (source: ${sourceText(r.design.kSource)})` : `${K_DEFAULT} assumed; PLN sets ${K_RANGE[0]} to ${K_RANGE[1]}${at.length === 2 ? `, difference ${rupiah(at[0])} to ${rupiah(at[1])}` : ""}`]];
}
/** The typed demand charge on its own line, with where it comes from. */
export function demandRow(r: Ready): Array<[string, string]> {
  const d = r.design;
  if (r.saving.demand !== null) return [["Biaya beban yang Anda isi", `${rupiah(r.saving.demand)} setahun, sumber: ${d.demandSource.trim()}; di luar tagihan mesin hitung`]];
  return d.demandIdrPerKva && !sourceText(d.demandSource) ? [["Biaya beban yang Anda isi", "tidak dihitung: sumbernya belum diisi"]] : [];
}
/** The proposal is in English, so its battery slide is too. Same figures as batteryRows. */
export function batterySlide(r: Ready): Array<[string, string]> {
  const peak = yearPeak(r.row), d = r.design, year = fullYear(r.measured), u = r.upgrade;
  const notes = r.study.warnings.length + (r.study.base.warnings?.length ?? 0);
  return [
    ["Size", `${num(r.row.count)} units, ${num(r.row.usableKwh)} kWh usable`],
    ...(d.goal === "peak" && peak ? [["Highest peak", `${num(peak.before)} kW with PV only, ${num(peak.after)} kW with the battery`]] as Array<[string, string]> : []),
    ...(d.goal === "backup" ? [["Load served in the tested outage", `${num(r.row.backedKwh, 1)} kWh`]] as Array<[string, string]> : []),
    [year ? "Difference in the simulated PLN bill" : "Difference in the simulated PLN bill, estimate", `${rupiah(r.saving.energy)} ${year ? "in year one" : "over 12 months"}`],
    ...kSlide(r),
    ...(r.saving.demand === null ? [] : [["Demand charge entered by hand", `${rupiah(r.saving.demand)} a year (source: ${d.demandSource.trim()}), not part of the simulated bill`]] as Array<[string, string]>),
    ...(u.state === "potential" ? [["Power upgrade", `conditional: ${rupiah(u.idr)} may be avoided, outside savings and payback. If the battery fails at a peak, demand can reach ${num(u.withoutKva)} kVA with sun and ${num(u.bareKva)} kVA without, above the ${num(u.fromKva)} kVA connection.`]] as Array<[string, string]> : []),
    ["Battery cost", r.capex === null ? "price not entered" : rupiah(r.capex)],
    ["Battery payback", !r.money ? "not calculated yet" : `${r.money.paybackYears !== null ? `about ${num(r.money.paybackYears, 1)} years` : "does not pay back"}${r.saving.demand === null ? "" : ", includes the demand charge entered by hand"}`],
    ["Battery NPV", r.money ? `${rupiah(r.money.npv)}${r.saving.demand === null ? "" : ", includes the demand charge entered by hand"}` : "not calculated yet"],
    ...(notes ? [["Note", "The bill excludes kVArh charges and taxes. See the technical report for the calculation notes."]] as Array<[string, string]> : [["Note", "The bill excludes kVArh charges and taxes."]] as Array<[string, string]>),
  ];
}
/** The computed battery in a few lines, the same wherever it is printed. Only a ready result has them. */
export function batteryRows(r: Ready): Array<[string, string]> {
  const peak = yearPeak(r.row), extra = (r.row.selfKwh - r.study.base.selfKwh) / 1000, year = fullYear(r.measured), d = r.design;
  const left = [d.installIdr === null ? "pemasangan" : "", d.omIdr === null ? "O&M baterai" : ""].filter(Boolean);
  return [
    ["Ukuran", `${num(r.row.count)} unit, ${num(r.row.usableKwh)} kWh bisa dipakai`],
    ["Data beban", periodText(r.measured)],
    ...(d.goal === "peak" && peak ? [["Puncak tertinggi", `${num(peak.before)} kW menjadi ${num(peak.after)} kW`], ["Hari target tidak terjaga", d.target.mode === "auto" ? "tidak dihitung tanpa target tetap" : `${num(r.row.failed.length)} hari pada data itu`]] as Array<[string, string]> : []),
    ...(d.goal === "backup" ? [["Beban dilayani saat padam yang dicoba", `${num(r.row.backedKwh, 1)} kWh`]] as Array<[string, string]> : []),
    ["Dipasok baterai ke gedung", `${num(extra, 1)} MWh dalam 12 bulan, termasuk yang diisi dari PLN`],
    [year ? "Selisih tagihan mesin hitung" : "Selisih tagihan, perkiraan", `${rupiah(r.saving.energy)} ${year ? "di tahun pertama" : "dalam 12 bulan"}`],
    ...(kNote(d, r.bill, r.row) ? [["Faktor K tarif WBP", kNote(d, r.bill, r.row)]] as Array<[string, string]> : []),
    ...demandRow(r),
    ...(r.upgrade.state === "off" ? [] : [["Tambah daya", upgradeText(r.upgrade)]] as Array<[string, string]>),
    ["Umur baterai", lifeText(r.row)],
    ["Biaya baterai", r.capex === null ? "harga belum diisi" : `${rupiah(r.capex)}${left.length ? `, belum termasuk ${left.join(" dan ")}` : ""}`],
    ["Balik modal baterai", paybackText(r, r.row, !!d.replaceYear)],
    ["NPV baterai", npvText(r)],
    ...warningTexts(r.study.warnings, r.study.base.warnings).map((w, i) => [i ? "" : "Catatan mesin hitung", w] as [string, string]),
    ["Tagihan mesin hitung", "tidak memuat biaya kVArh, PPJ dan pajak lain"],
  ];
}
