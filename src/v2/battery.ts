// The project's battery, typed once and read everywhere (drawings, plan, BoQ, economics, report).
// Results come from the engine; this file only shapes its input, keeps what it answered and adds up money.
import type { BatterySystem } from "../engine/types/BatterySystem";
import type { PeakDayFailure } from "../engine/types/PeakDayFailure";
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
  goal: BatteryGoal; unit: BatteryUnit; count: number; /** "dc": behind a hybrid inverter. */ coupling: "ac" | "dc";
  reservePct: number | null; /** Discharge only in the peak-tariff hours. */ wbpOnly?: boolean;
  /** Peak goal: follow the last 24 hours, or hold each month to a part of its peak or to a number of kW. */
  target: { mode: "auto" | "pct" | "kw"; value: number | null };
  demandIdrPerKva: number | null; demandSource: string; installIdr: number | null; replaceIdr: number | null; replaceYear: number | null;
  /** A blackout to try: month-day, first hour, how many hours. */ outage: { date: string; hour: number; hours: number } | null;
  /** The connection the customer would ask PLN for without a battery. The present one is the project's own. */
  upgradeKva: number | null; powerFactor: number | null; feeBand: FeeBand | "own" | null; feeIdrPerVa: number | null; feeSource: string;
}

/** The engine's own defaults (helio BatterySystem, round trip from NREL SAM's LFP case). Shown, and replaced by the datasheet. */
export const DEFAULTS = { socMin: 5, socMax: 95, rtePct: 91 } as const;
export const DEFAULT_SOURCE = "bawaan mesin hitung helio (efisiensi bolak-balik dari contoh LFP NREL SAM)";

const EMPTY_UNIT: BatteryUnit = { name: "", source: "", chemistry: "lfp", kwh: null, chargeKw: null, dischargeKw: null, socMin: null, socMax: null, rtePct: null, acVoltage: null, acCurrentA: null, phases: 3, widthMm: null, depthMm: null, heightMm: null, weightKg: null, clearFrontMm: null, clearSideMm: null, clearBackMm: null, priceIdr: null };
export const newBattery = (goal: BatteryGoal): BatteryDesign => ({ goal, unit: { ...EMPTY_UNIT }, count: 1, coupling: "ac", reservePct: null, target: { mode: "pct", value: null }, demandIdrPerKva: null, demandSource: "", installIdr: null, replaceIdr: null, replaceYear: null, outage: null, upgradeKva: null, powerFactor: null, feeBand: null, feeIdrPerVa: null, feeSource: "" });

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
  if (!d || !u || !u.kwh || !u.dischargeKw || !(d.count >= 1)) return null;
  const n = Math.round(d.count), powerKw = u.dischargeKw * n, ac = d.coupling === "ac";
  const amps = !ac ? null : u.acCurrentA ? u.acCurrentA * n : u.acVoltage ? (powerKw * 1000) / ((u.phases === 3 ? Math.sqrt(3) : 1) * u.acVoltage * PF) : null;
  return {
    name: u.name.trim() || "Baterai", count: n, coupling: d.coupling, goal: d.goal, powerKw, chargeKw: (u.chargeKw ?? u.dischargeKw) * n,
    capacityKwh: u.kwh * n, usableKwh: (u.kwh * n * Math.max(0, (u.socMax ?? DEFAULTS.socMax) - Math.max(u.socMin ?? DEFAULTS.socMin, d.reservePct ?? 0))) / 100,
    acCurrentA: amps, currentFromDatasheet: ac && !!u.acCurrentA, acVoltage: ac ? u.acVoltage : null, phases: u.phases, bus: ac ? "panel-ac" : site?.hybrid ? "inverter-dc" : null, source: u.source.trim(), priceIdr: u.priceIdr,
    size: u.widthMm && u.depthMm ? { w: u.widthMm, d: u.depthMm, h: u.heightMm } : null,
    clear: u.clearFrontMm || u.clearSideMm || u.clearBackMm ? { front: u.clearFrontMm ?? 0, side: u.clearSideMm ?? 0, back: u.clearBackMm ?? 0 } : null,
  };
}

/** What still has to be typed before the engine can run. */
export function missingBattery(d: BatteryDesign): string[] {
  const u = d.unit, out: string[] = [];
  if (!u.kwh) out.push("kapasitas per unit (kWh)");
  if (!u.chargeKw) out.push("daya isi (kW)");
  if (!u.dischargeKw) out.push("daya lepas (kW)");
  if (!u.source.trim()) out.push("sumber angka (datasheet)");
  if (d.goal === "backup" && !d.reservePct) out.push("cadangan yang ditahan (%)");
  if (d.goal === "peak" && d.target.mode !== "auto" && !d.target.value) out.push("target puncak");
  const min = u.socMin ?? DEFAULTS.socMin, max = u.socMax ?? DEFAULTS.socMax;
  if (min >= max) out.push("batas isi bawah harus di bawah batas atas");
  return out;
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

export function toSystem(d: BatteryDesign, count: number, offsetH: number): BatterySystem {
  const u = d.unit, n = Math.max(1, Math.round(count));
  const socMin = u.socMin ?? DEFAULTS.socMin, socMax = u.socMax ?? DEFAULTS.socMax, side = Math.sqrt((u.rtePct ?? DEFAULTS.rtePct) / 100) * 100;
  return {
    chemistry: u.chemistry, capacity_kwh: u.kwh! * n, soc_min_pct: socMin, soc_max_pct: socMax, initial_soc_pct: Math.min(socMax, Math.max(socMin, 20)),
    charge_power_kw: u.chargeKw! * n, discharge_power_kw: u.dischargeKw! * n, charge_efficiency_pct: side, discharge_efficiency_pct: side,
    aux_load_kw: 0, self_discharge_pct_per_day: 0, eol_capacity_pct: 70, topology: d.coupling === "dc" ? "hybrid" : "ac_coupled", sku_id: u.skuId ?? null,
    dispatch: {
      strategy: d.goal === "peak" ? "peak_shaving" : d.goal === "self" && d.wbpOnly ? "wbp_shift" : "self_consumption",
      cyclic_soc: false, allow_grid_charge: false, backup_reserve_pct: d.reservePct ?? 0, outage_hours: d.goal === "backup" ? outageHours(d.outage, offsetH) : [],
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
  /** Solar the engine booked as charge into a full battery, taken out of the loss above. */ phantomKwh: number;
  months: MonthPeak[]; failed: PeakDayFailure[]; capacityPct: number[]; eolYear: number | null;
  /** Load the grid and battery could not serve while the grid was off, and what the battery did serve. */ unservedKwh: number; backedKwh: number;
}
export interface Study {
  key: string; ranAt: string; engine: string; minutes: number | null; warnings: string[];
  /** The same project without a battery. */ base: { simId: string; billIdr: number; selfKwh: number; exportKwh: number; savingIdr: number; pvKwh: number };
  rows: StudyRow[];
}

/**
 * Changes when anything changes that the sizes were computed from, so an answer can only be read under the inputs
 * that produced it. Prices, names and the number of units are not in it. `run` is the Hitung the input comes from.
 */
export function studyKey(d: BatteryDesign, run: { simulation_id: string; design_key?: string }, loadId: string): string {
  const s = toSystem({ ...d, unit: { ...d.unit, kwh: d.unit.kwh ?? 0, chargeKw: d.unit.chargeKw ?? 0, dischargeKw: d.unit.dischargeKw ?? 0 } }, 1, 0);
  return JSON.stringify([3 /* shape of a kept study */, run.simulation_id, run.design_key ?? "", loadId, { ...s, sku_id: null }]);
}
/** Sizes to try: a spread around the usual counts, and the chosen one. */
export const sweepCounts = (chosen: number): number[] => [...new Set([1, 2, 3, 4, 6, Math.max(1, Math.round(chosen))])].sort((a, b) => a - b);

/**
 * TEMPORARY, remove once helio battery/peak.rs limits PV charge to the room left (with phantomKwh and the bound in
 * dayOf). With a right engine it changes nothing; battery.test.ts holds that.
 * The engine's peak path books solar surplus as charge even when the battery is full. The
 * discharge and the state of charge are right, so charge is bounded by what they allow: what came out divided
 * by the round trip, plus at most one battery of difference between the start and the end of the year.
 */
export function rowOf(count: number, out: any, rtePct: number): StudyRow {
  const b = out.battery, p = out.peak_shaving ?? b?.peak_shaving;
  const real = b.annual_discharge_kwh / (rtePct / 100), over = b.annual_charge_kwh - real;
  const phantom = over > b.usable_kwh ? over : 0;
  return {
    count, simId: out.simulation_id, usableKwh: b.usable_kwh,
    billIdr: out.post_solar_annual_pln_bill_idr, selfKwh: out.annual_self_consumed_kwh, exportKwh: phantom && out.annual_grid_export_kwh > 0 ? null : out.annual_grid_export_kwh,
    lossKwh: Math.max(0, b.annual_charge_kwh - phantom - b.annual_discharge_kwh), phantomKwh: phantom,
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
  /** Change of the PLN bill from energy (and the minimum bill), PV alone minus PV with battery. */ energy: number;
  /** null: no demand charge typed, or the goal has no peak report. */ demand: number | null; total: number;
}
export function savingOf(r: StudyRow, base: Study["base"], demandIdrPerKva: number | null): Saving {
  const energy = base.billIdr - r.billIdr;
  const demand = demandIdrPerKva && r.months.length ? r.months.reduce((a, m) => a + (m.before - m.after) * demandIdrPerKva, 0) : null;
  return { energy, demand, total: energy + (demand ?? 0) };
}

export const capexOf = (d: BatteryDesign, count: number): number | null => (d.unit.priceIdr ? d.unit.priceIdr * count + (d.installIdr ?? 0) : null);

export interface Money { paybackYears: number | null; npv: number; years: Array<{ year: number; saving: number; cost: number; cumulative: number }> }
/**
 * An estimate from one computed year: the saving rises with the tariff and falls with the capacity the engine expects
 * to be left. The engine's degradation list is not re-billed year by year, so the screen calls this an estimate.
 */
export function money(yearOne: number, capex: number, a: { escalationPct: number; discountRatePct: number; lifetimeYears: number }, capacityPct: number[], replace: { year: number | null; idr: number | null }, /** Received once, at the start. */ once = 0): Money {
  let cumulative = once - capex, npv = once - capex, payback: number | null = once >= capex ? 0 : null;
  const years = [];
  for (let y = 1; y <= a.lifetimeYears; y++) {
    // A replacement brings the capacity back to new.
    const age = replace.year && y > replace.year ? y - replace.year : y;
    const left = capacityPct.length ? (capacityPct[Math.min(age, capacityPct.length) - 1] ?? 100) / 100 : 1;
    const saving = yearOne * (1 + a.escalationPct / 100) ** (y - 1) * left, cost = replace.year === y ? replace.idr ?? 0 : 0;
    const before = cumulative;
    cumulative += saving - cost;
    npv += (saving - cost) / (1 + a.discountRatePct / 100) ** y;
    if (payback === null && cumulative >= 0 && saving > cost) payback = y - 1 + -before / (saving - cost);
    years.push({ year: y, saving, cost, cumulative });
  }
  return { paybackYears: payback, npv, years };
}

// ---------------- the PLN connection the battery makes unnecessary ----------------
export type FeeBand = "tr100" | "tr200" | "tm" | "tt";
/** Permen ESDM 27/2017, Lampiran I, biaya penyambungan for new connections and tambah daya, Rp per VA. */
export const FEES: ReadonlyArray<{ id: FeeBand; label: string; idr: number; over?: number; upTo?: number }> = [
  { id: "tr100", label: "Tegangan rendah, di atas 2.200 VA sampai 100 kVA", idr: 969, over: 2.2, upTo: 100 },
  { id: "tr200", label: "Tegangan rendah, di atas 100 sampai 200 kVA", idr: 775, over: 100, upTo: 200 },
  { id: "tm", label: "Tegangan menengah", idr: 631 },
  { id: "tt", label: "Tegangan tinggi", idr: 535 },
];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export type Upgrade =
  | { state: "off" }
  | { state: "data"; why: string }
  | { state: "no"; why: string }
  | { state: "yes"; /** One time, year 0. Never part of the yearly bill saving. */ idr: number; fromKva: number; toKva: number; feeIdrPerVa: number; source: string };

/** The fee not paid because the measured peaks, with this battery, stay inside the present connection in every month. */
export function upgradeOf(d: BatteryDesign, row: StudyRow, presentKva: number | null): Upgrade {
  const to = d.upgradeKva;
  if (!to) return { state: "off" };
  const need = (why: string): Upgrade => ({ state: "data", why });
  if (d.goal !== "peak" || row.months.length < 12) return need("puncak bulanan hanya ada pada tujuan Pangkas beban puncak");
  if (!presentKva) return need("daya tersambung sekarang (Kalkulator daya, lalu Hitung ulang)");
  if (to <= presentKva) return { state: "no", why: `rencana ${num(to)} kVA tidak lebih besar dari daya sekarang ${num(presentKva)} kVA` };
  const pf = d.powerFactor;
  if (!pf || pf <= 0 || pf > 1) return need("faktor daya pelanggan");
  const band = FEES.find((f) => f.id === d.feeBand), fee = d.feeBand === "own" ? d.feeIdrPerVa : band?.idr;
  if (!fee) return need("tarif biaya penyambungan per VA");
  if (d.feeBand === "own" && !d.feeSource.trim()) return need("sumber tarif biaya penyambungan");
  if (band && ((band.over && to <= band.over) || (band.upTo && to > band.upTo))) return need(`tarif yang dipilih tidak berlaku untuk ${num(to)} kVA`);
  const over = row.months.filter((m) => m.after / pf > presentKva);
  const where = over.length === 12 ? `semua bulan (tertinggi ${num(Math.max(...over.map((m) => m.after)) / pf)} kVA)` : over.map((m) => `${MONTHS[m.month - 1]} (${num(m.after / pf)} kVA)`).join(", ");
  if (over.length) return { state: "no", why: `dengan baterai pun puncak melewati ${num(presentKva)} kVA pada ${where}` };
  if (row.months.every((m) => m.before / pf <= presentKva)) return { state: "no", why: `tanpa baterai pun puncak terukur muat dalam ${num(presentKva)} kVA, jadi bukan baterai yang menghindarkannya` };
  return { state: "yes", idr: (to - presentKva) * 1000 * fee, fromKva: presentKva, toKva: to, feeIdrPerVa: fee, source: d.feeBand === "own" ? d.feeSource.trim() : "Permen ESDM 27/2017, Lampiran I" };
}
export const upgradeText = (u: Upgrade): string =>
  u.state === "yes" ? `${rupiah(u.idr)} sekali di tahun 0 (${num(u.fromKva)} ke ${num(u.toKva)} kVA, ${rupiah(u.feeIdrPerVa)} per VA, ${u.source})` : u.state === "off" ? "" : u.state === "data" ? `data kurang: ${u.why}` : `tidak dihitung: ${u.why}`;
/** Payback of one size: the battery's yearly saving, with the avoided connection fee once. */
export const moneyOf = (d: BatteryDesign, row: StudyRow, yearOne: number, capex: number | null, assume: Situation["assume"], upgrade: Upgrade): Money | null =>
  capex !== null && assume ? money(yearOne, capex, assume, row.capacityPct, { year: d.replaceYear, idr: d.replaceIdr }, upgrade.state === "yes" ? upgrade.idr : 0) : null;

// ---------------- one day of the year ----------------
export interface DayHour { hour: number; load: number; before: number; after: number; sun: number; charge: number; discharge: number; soc: number; sunToLoad: number; sunToBattery: number; gridToBattery: number; batteryToLoad: number; gridToLoad: number; export: number }
/** The 24 hours of day `day` (0..364) from the engine's hourly series. "Before" is the grid draw with sun and no battery. */
export function toLocalClock(h: Record<string, number[]>): Record<string, number[]> {
  const n = h.hour?.length ?? 0, at = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) at[dayOfYear(h.month[i], h.day[i]) * 24 + h.hour[i]] = i;
  return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Array.isArray(v) && v.length === n ? at.map((i) => v[i]) : v]));
}
/** One day of the series, which must already be on the local clock. */
export function dayOf(h: Record<string, number[]>, day: number, battery: { kwh: number; rtePct: number }): DayHour[] {
  const side = Math.sqrt(battery.rtePct / 100);
  const v = (k: string, i: number) => h[k]?.[i] ?? 0;
  return Array.from({ length: 24 }, (_, k) => {
    const i = day * 24 + k, load = v("load_power", i), direct = v("pv_to_load_power", i), discharge = v("bess_discharge_power", i);
    // TEMPORARY with rowOf: only the charge the state of charge can account for. The first hour has no earlier one.
    const booked = v("bess_charge_power", i), can = i ? Math.max(0, ((((v("soc_pct", i) - v("soc_pct", i - 1)) / 100) * battery.kwh) + discharge / side) / side) : booked;
    const charge = booked - can > 0.05 ? can : booked, gridCharge = Math.min(v("grid_to_batt_power", i), charge), sunCharge = Math.min(v("pv_to_batt_power", i), charge - gridCharge);
    return {
      hour: k, load, before: Math.max(0, load - direct), after: v("grid_import_power", i), sun: direct + sunCharge + v("pv_export_power", i),
      charge, discharge, soc: v("soc_pct", i),
      sunToLoad: direct, sunToBattery: sunCharge, gridToBattery: gridCharge, batteryToLoad: v("batt_to_load_power", i), gridToLoad: v("grid_to_load_power", i), export: v("pv_export_power", i),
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
export interface Ready { state: "ready"; design: BatteryDesign; study: Study; row: StudyRow; saving: Saving; upgrade: Upgrade; capex: number | null; /** null: price or assumptions unknown. */ money: Money | null }
/** Only "ready" holds numbers, so nothing else can print one. */
export type BatteryResult =
  | { state: "none" }
  | { state: "incomplete"; why: string[] }
  | { state: "blocked"; on: "load" | "micro" | "account" | "calc"; title: string }
  | { state: "pending"; step: string }
  | { state: "failed"; message: string }
  | Ready;

export interface Situation {
  design: BatteryDesign | null; site: SiteAc; micro: boolean; full: boolean;
  loadId: string | null; run: { simulation_id: string; design_key?: string; input?: { contracted_power_kva?: number | null } | null } | null; /** Why that run no longer fits the design. */ staleRun: string | null;
  cached: { key: string; study: Study | null; step: string; error: string } | null;
  assume: { escalationPct: number; discountRatePct: number; lifetimeYears: number } | null;
}
export function batteryResult(s: Situation): BatteryResult {
  const d = s.design;
  if (!d) return { state: "none" };
  const why = [...misfits(d, s.site), ...missingBattery(d).map((m) => `Isi ${m}`)];
  if (why.length) return { state: "incomplete", why };
  if (!s.loadId) return { state: "blocked", on: "load", title: "Data beban pelanggan belum ada" };
  if (s.micro) return { state: "blocked", on: "micro", title: "Mesin hitung belum mengenal mikroinverter" };
  if (!s.run || s.staleRun) return { state: "blocked", on: s.full ? "calc" : "account", title: s.staleRun ?? "Hitung belum dijalankan" };
  const c = s.cached && s.cached.key === studyKey(d, s.run, s.loadId) ? s.cached : null;
  const row = c?.study?.rows.find((r) => r.count === Math.round(d.count));
  if (!c?.study || !row) {
    if (c?.error) return { state: "failed", message: c.error };
    return s.full ? { state: "pending", step: c?.step || "Menghitung" } : { state: "blocked", on: "account", title: "Akun ini belum punya mesin hitung penuh" };
  }
  const saving = savingOf(row, c.study.base, d.demandIdrPerKva), capex = capexOf(d, row.count);
  const upgrade = upgradeOf(d, row, s.run.input?.contracted_power_kva ?? null);
  return { state: "ready", design: d, study: c.study, row, saving, upgrade, capex, money: moneyOf(d, row, saving.total, capex, s.assume, upgrade) };
}

/** The answer in one or two sentences: what it does to the peak or the energy, then the money and why. */
export function verdict(r: Ready, golongan: string | null): string {
  const peak = yearPeak(r.row), fed = (r.row.selfKwh - r.study.base.selfKwh) / 1000, total = Math.round(r.saving.total), demand = r.saving.demand !== null;
  const g = golongan ? `golongan ${golongan}` : "golongan pelanggan ini";
  let does: string;
  if (r.design.goal === "peak" && peak) {
    const fail = r.design.target.mode !== "auto" && r.row.failed.length ? `, tetapi target gagal di ${num(r.row.failed.length)} hari` : "";
    does = peak.cut > 0.5 ? `Puncak setahun turun dari ${num(peak.before)} menjadi ${num(peak.after)} kW${fail}.` : `Puncak setahun tidak turun (${num(peak.before)} kW).`;
  } else if (r.design.goal === "backup") does = r.design.outage ? `Pada padam yang dicoba, baterai melayani ${num(r.row.backedKwh, 1)} kWh${r.row.unservedKwh > 0.05 ? ` dan ${num(r.row.unservedKwh, 1)} kWh tidak terlayani` : ""}.` : "Cadangan ditahan; isi tanggal padam untuk mencobanya.";
  else does = `Baterai memasok ${num(fed, 1)} MWh setahun ke gedung.`;
  if (r.design.goal !== "backup" && r.design.reservePct) does += ` ${num(r.design.reservePct)} % isi ditahan untuk cadangan.`;
  const noCharge = r.design.goal === "peak" && !demand ? ` PLN tidak menagih puncak kW pada ${g}` : "";
  const money = total > 0 ? `Tagihan turun ${rupiah(total)} di tahun pertama${demand ? ", termasuk biaya beban yang Anda isi" : ""}.`
    : total < 0 ? `Tidak menghemat: tagihan malah naik ${rupiah(-total)} setahun, karena ada rugi isi dan lepas${noCharge ? ` dan${noCharge}` : ""}.`
      : `Tidak menghemat: tagihan tidak berubah${noCharge ? `, karena${noCharge}` : ""}.`;
  const once = r.upgrade.state === "yes" ? ` Tambah daya ke ${num(r.upgrade.toKva)} kVA tidak perlu: hemat sekali ${rupiah(r.upgrade.idr)}.` : "";
  const unused = r.design.demandIdrPerKva && !demand ? " Biaya beban tidak ikut dihitung pada tujuan ini." : "";
  return `${does} ${money}${unused}${once}`;
}

/** The computed battery in a few lines, the same wherever it is printed. Only a ready result has them. */
export function batteryRows(r: Ready): Array<[string, string]> {
  const peak = yearPeak(r.row), extra = (r.row.selfKwh - r.study.base.selfKwh) / 1000;
  return [
    ["Ukuran", `${num(r.row.count)} unit, ${num(r.row.usableKwh)} kWh bisa dipakai`],
    ...(r.design.goal === "peak" && peak ? [["Puncak setahun", `${num(peak.before)} kW menjadi ${num(peak.after)} kW`], ["Hari target tidak terjaga", r.design.target.mode === "auto" ? "tidak dihitung tanpa target tetap" : `${num(r.row.failed.length)} hari di tahun data terukur`]] as Array<[string, string]> : []),
    ...(r.design.goal === "backup" ? [["Beban dilayani saat padam yang dicoba", `${num(r.row.backedKwh, 1)} kWh`]] as Array<[string, string]> : []),
    ["Dipasok baterai ke gedung", `${num(extra, 1)} MWh per tahun, termasuk yang diisi dari PLN`],
    ["Hemat tagihan dari baterai", `${rupiah(r.saving.total)} di tahun pertama`],
    ...(r.upgrade.state === "off" ? [] : [["Tambah daya yang tidak perlu", upgradeText(r.upgrade)]] as Array<[string, string]>),
    ["Biaya baterai", r.capex === null ? "harga belum diisi" : rupiah(r.capex)],
    ["Balik modal baterai", r.money === null ? "belum bisa dihitung" : r.money.paybackYears === null ? "tidak kembali dalam umur sistem" : `${num(r.money.paybackYears, 1)} tahun`],
  ];
}
