// Sizing from electricity bills for on-grid, off-grid and hybrid, with PLN's 40-hour minimum bill as an upper limit.
// The formulas are those of the workbook "Kalkulator Sizing PLTS Presisi, Revisi"; sizing.test.ts holds its numbers.
import type { PowerCalculatorData } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import { isNum } from "./format";

/** Percentages are 0 to 100. The defaults are the workbook's. */
export const SIZING_DEFAULTS = {
  psh: 4.2, prOnGridPct: 80, prHybridPct: 78, prOffGridPct: 72, dcAc: 1.15, maxOfPlnPct: 100, selfUsePct: 85, windowHours: 8,
  moduleWp: 625, dodPct: 80, batteryEffPct: 90, cRate: 0.5, backupHours: 3, criticalPct: 100, autonomyDays: 1, offGridSafety: 1.15, offGridSurge: 1.5, hybridSurge: 1.25, powerFactor: 0.85,
  /** Share of a day's energy used while the sun is up, when the bill has no LWBP. 0: worked out from the operating hours. */
  daytimePct: 0,
};
export type SizingInputs = typeof SIZING_DEFAULTS;
export const sizingInputs = (layout: SavedLayout | null): SizingInputs => {
  const r = (layout?.settings as any)?.sizing ?? {};
  return Object.fromEntries(Object.entries(SIZING_DEFAULTS).map(([k, v]) => [k, isNum(r[k]) && (r[k] > 0 || k === "daytimePct") ? r[k] : v])) as SizingInputs;
};
/** One shift of about 10 hours, two shifts of 16, or around the clock. */
export const daytimeShare = (opHours: number) => (opHours <= 12 ? 80 : opHours <= 18 ? 50 : 40);

/** Tariff classes with separate peak hours; only these have the 40-hour limit in the workbook. */
const TIMED = new Set(["I2", "I3", "B3", "P2"]);
export function minimumBill(tariffGroup: string): boolean | null {
  const m = /^\s*([A-Z])\s*[-.]?\s*(\d)/i.exec(tariffGroup);
  return m ? TIMED.has(m[1].toUpperCase() + m[2]) : null;
}

export type Topology = "onGrid" | "offGrid" | "hybrid";
export const topologyOf = (connection: string | undefined): Topology => (connection === "Hybrid" ? "hybrid" : connection === "Off-Grid" ? "offGrid" : "onGrid");
export interface SizedMonth { month: number; label: string; perDay: number; loadKw: number; daytime: number; fromLwbp: boolean }
export interface SystemSize { kwp: number; /** Before the minimum-bill limit. */ wantedKwp: number; modules: number; inverterKw: number; batteryKwh: number | null; kwhPerMonth: number }
export interface Sizing {
  months: Array<SizedMonth | null>;
  basis: "LWBP" | "kWh total" | "LWBP dan kWh total" | null;
  perDay: number; loadKw: number; daytimePerDay: number;
  systems: Record<Topology, SystemSize> | null;
  /** The contracted power held the on-grid size back in at least one month. */
  cappedByPln: boolean;
  /** Smallest monthly use that must stay on PLN; null when the class has no such rule, or it is not known. */
  minimumKwh: number | null;
  /** What still has to be known before the limits can be checked. */
  missing: Array<"kva" | "tariff">;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function sizeSystems(d: PowerCalculatorData, i: SizingInputs): Sizing {
  const months = d.months.map((m): SizedMonth | null => {
    const kwh = Math.max(m.kwhTotal, m.kwhLwbp);
    if (!(kwh > 0 && m.workDays > 0 && m.opHoursPerDay > 0)) return null;
    const perDay = kwh / m.workDays, base = { month: m.month, label: m.label, perDay };
    // Off-peak lasts 19 hours, but the load only runs during its own hours: dividing by 19 halves it.
    const hours = Math.min(m.opHoursPerDay, m.lwbpHoursPerDay || m.opHoursPerDay);
    if (m.kwhLwbp > 0) {
      const day = m.kwhLwbp / m.workDays, loadKw = day / hours;
      return { ...base, loadKw, daytime: Math.min(day, loadKw * Math.min(i.windowHours, hours)), fromLwbp: true };
    }
    return { ...base, loadKw: perDay / m.opHoursPerDay, daytime: (perDay * (i.daytimePct || daytimeShare(m.opHoursPerDay))) / 100, fromLwbp: false };
  });
  const used = months.flatMap((m, k) => (m ? [{ ...m, days: d.months[k].workDays, kwh: Math.max(d.months[k].kwhTotal, d.months[k].kwhLwbp) }] : []));
  const timed = minimumBill(d.tariffGroup), kva = d.installedKva > 0 ? d.installedKva : null;
  const missing: Sizing["missing"] = [...(kva === null ? ["kva" as const] : []), ...(timed === null ? ["tariff" as const] : [])];
  const minimumKwh = timed && kva !== null ? 40 * kva : null;
  if (!used.length) return { months, basis: null, perDay: 0, loadKw: 0, daytimePerDay: 0, systems: null, cappedByPln: false, minimumKwh, missing };

  const cap = kva === null ? Infinity : kva * i.powerFactor * (i.maxOfPlnPct / 100) * i.dcAc;
  const on = i.prOnGridPct / 100, hy = i.prHybridPct / 100, off = i.prOffGridPct / 100, stored = (i.dodPct / 100) * (i.batteryEffPct / 100);
  const onGrid = used.map((m) => Math.min((m.daytime * i.selfUsePct) / 100 / (i.psh * on), cap));
  const offGrid = used.map((m) => (m.perDay * i.offGridSafety) / (i.psh * off)), hybrid = used.map((m) => m.daytime / (i.psh * hy));
  const critical = used.map((m) => (m.loadKw * i.criticalPct) / 100), days = mean(used.map((m) => m.days));
  /** Energy the panels may replace each month without going under the minimum bill, as a size. */
  const limit = (pr: number) => (minimumKwh === null ? Infinity : Math.max(0, mean(used.map((m) => m.kwh)) - minimumKwh) / (30 * i.psh * pr));
  /** `inverterKw` gets the part of the wanted size that is left after the limit. */
  const size = (wanted: number[], pr: number, max: number, inverterKw: (share: number) => number, batteryKwh: number | null): SystemSize => {
    const wantedKwp = mean(wanted), kwp = Math.min(wantedKwp, max);
    return { kwp, wantedKwp, modules: Math.max(0, Math.ceil((kwp * 1000) / i.moduleWp - 1e-9)), inverterKw: inverterKw(wantedKwp > 0 ? kwp / wantedKwp : 0), batteryKwh, kwhPerMonth: kwp * i.psh * pr * days };
  };
  const kinds = new Set(used.map((m) => m.fromLwbp));
  return {
    months, missing, minimumKwh, perDay: mean(used.map((m) => m.perDay)), loadKw: mean(used.map((m) => m.loadKw)), daytimePerDay: mean(used.map((m) => m.daytime)),
    basis: kinds.size > 1 ? "LWBP dan kWh total" : kinds.has(true) ? "LWBP" : "kWh total", cappedByPln: onGrid.some((k) => k === cap),
    systems: {
      onGrid: size(onGrid, on, limit(on), (k) => (mean(onGrid) * k) / i.dcAc, null),
      offGrid: size(offGrid, off, Infinity, () => mean(used.map((m, k) => Math.max(m.loadKw * i.offGridSurge, offGrid[k] / i.dcAc))), mean(used.map((m) => (m.perDay * i.autonomyDays) / stored))),
      hybrid: size(hybrid, hy, limit(hy), (k) => mean(critical.map((c, n) => Math.max(c * i.hybridSurge, (hybrid[n] * k) / i.dcAc))), mean(critical.map((c) => Math.max((c * i.backupHours) / stored, c / i.cRate)))),
    },
  };
}
