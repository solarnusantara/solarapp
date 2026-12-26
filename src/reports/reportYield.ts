// From the hourly simulation to the yield the PDF report prints: calendar, losses entered by hand, and the PR decision.
import type { HourlySimResponse } from "../api";
import type { SolarYieldResult } from "../gisSolarService";

const P90_FACTOR = 1 - 1.282 * 0.056;
const CO2_TON_PER_MWH = 0.87;

/** Days of each month in the simulated year. NASA POWER 2024 has 8,784 hours, so its February has 29 days. */
export function monthDays(hoursSimulated: number): number[] {
  return [31, hoursSimulated === 8784 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
}

export function simResponseToYield(sim: HourlySimResponse, lat: number, lng: number, tariffIdr = NaN): SolarYieldResult {
  const days = monthDays(sim.hoursSimulated);
  const annualEnergyMwh = Number((sim.energyAcKwh / 1000).toFixed(1));
  const l = sim.losses;
  return {
    coordinates: { lat, lng },
    capacityKwp: sim.capacityKwp,
    annualGhi: Number((sim.ghiKwhM2 / days.reduce((a, b) => a + b, 0)).toFixed(2)),
    annualGhiTotalKwhM2: sim.ghiKwhM2,
    annualPoaTotalKwhM2: sim.poaKwhM2,
    annualTemp: sim.avgDaytimeTempC,
    pr: sim.pr,
    specificYield: Math.round(sim.specificYield),
    annualEnergyMwh,
    p90EnergyMwh: Number((annualEnergyMwh * P90_FACTOR).toFixed(1)),
    carbonOffsetTons: Number(((sim.energyAcKwh / 1000) * CO2_TON_PER_MWH).toFixed(1)),
    annualSavingsIdr: Math.round(sim.energyAcKwh * tariffIdr),
    monthly: sim.monthly.map((m, i) => ({
      month: m.month,
      monthIndex: m.monthIndex,
      ghi: Number((m.ghiKwhM2 / days[i]).toFixed(2)),
      temp: m.avgDaytimeTempC,
      dailyEnergyKwh: Math.round(m.energyAcKwh / days[i]),
      monthlyEnergyKwh: Math.round(m.energyAcKwh),
      savingsIdr: Math.round(m.energyAcKwh * tariffIdr),
    })),
    losses: {
      iam: l.iamPct,
      soiling: l.soilingPct,
      temperature: l.temperaturePct,
      mismatch: l.mismatchPct,
      inverter: l.inverterEffPct,
      cabling: Number((l.dcWiringPct + l.acWiringPct).toFixed(1)),
      shading: l.shadingPct,
      lid: l.lidPct,
      availability: l.availabilityPct,
      clipping: l.clippingPct,
      totalLossPct: l.totalLossPct,
    },
    source: sim.source,
    fetchedAt: new Date().toISOString(),
  };
}

/** Fills in the savings of a yield that has none yet. Without a price they stay NaN, which every page prints as not computed. */
export function priceYield(y: SolarYieldResult, rate: number | null): SolarYieldResult {
  if (rate === null || Number.isFinite(y.annualSavingsIdr)) return y;
  return { ...y, annualSavingsIdr: Math.round(y.monthly.reduce((a, m) => a + m.monthlyEnergyKwh, 0) * rate), monthly: y.monthly.map((m) => ({ ...m, savingsIdr: Math.round(m.monthlyEnergyKwh * rate) })) };
}

/** Every number that follows from energy moves together, so PR = energy / (kWp × POA) still holds. */
function scaleEnergy(y: SolarYieldResult, factor: number): SolarYieldResult {
  const r1 = (v: number) => Number((v * factor).toFixed(1));
  const pr = y.pr * factor;
  return {
    ...y,
    pr,
    specificYield: Math.round(y.specificYield * factor),
    annualEnergyMwh: r1(y.annualEnergyMwh),
    p90EnergyMwh: y.p90EnergyMwh === undefined ? undefined : r1(y.p90EnergyMwh),
    carbonOffsetTons: r1(y.carbonOffsetTons),
    annualSavingsIdr: Math.round(y.annualSavingsIdr * factor),
    monthly: y.monthly.map((m) => ({
      ...m,
      dailyEnergyKwh: Math.round(m.dailyEnergyKwh * factor),
      monthlyEnergyKwh: Math.round(m.monthlyEnergyKwh * factor),
      savingsIdr: Math.round(m.savingsIdr * factor),
    })),
    losses: { ...y.losses, totalLossPct: Number(((1 - pr) * 100).toFixed(2)) },
  };
}

/** Losses the simulation takes no input for. The others reach it through the condition set. */
const NOT_SIMULATED = ["lowLight", "moduleQuality", "transformer"] as const;
/** Losses the simulation works out itself, replaced when an engineer has a better number. */
const REPLACES = ["iam", "temperature"] as const;
export type LossOverrides = Partial<Record<string, { value: number; evidence?: string }>>;

/** What the overrides do to energy. `simulated`: the percentage the simulation found for a loss. */
export function lossFactor(overrides: LossOverrides, simulated: (key: string) => number | undefined) {
  const used: Array<{ key: string; pct: number }> = [];
  let factor = 1;
  const pctOf = (k: string) => {
    const v = overrides[k]?.value;
    return typeof v === "number" && v >= 0 && v < 100 ? v : null;
  };
  for (const k of NOT_SIMULATED) {
    const v = pctOf(k);
    if (v === null) continue;
    factor *= 1 - v / 100;
    used.push({ key: k, pct: v });
  }
  for (const k of REPLACES) {
    const v = pctOf(k), was = simulated(k);
    if (v === null || was === undefined || !Number.isFinite(was)) continue;
    factor *= (1 - v / 100) / (1 - was / 100);
    used.push({ key: k, pct: v });
  }
  return { factor, used };
}

export function applyLossOverrides(y: SolarYieldResult, overrides: LossOverrides): SolarYieldResult {
  const { factor, used } = lossFactor(overrides, (k) => y.losses[k as (typeof REPLACES)[number]]);
  if (factor === 1) return y;
  return scaleEnergy({ ...y, losses: { ...y.losses, ...Object.fromEntries(used.map((u) => [u.key, u.pct])) } }, factor);
}

/** What the report does with the performance ratio. Decided per project by an engineer. */
export type ReportPrMode = "auto" | "manual" | "hidden";
export interface ReportPr { mode: ReportPrMode; pct: number | null; basis: string }
export const AUTO_PR: ReportPr = { mode: "auto", pct: null, basis: "" };

/** Why a manual PR cannot be used yet; null when it can. */
export function reportPrError(p: ReportPr): string | null {
  if (p.mode !== "manual") return null;
  if (p.pct === null || !Number.isFinite(p.pct) || p.pct < 50 || p.pct > 95) return "Isi PR antara 50 dan 95%.";
  return p.basis.trim() ? null : "Isi dasar penetapan PR, misalnya nama engineer dan alasannya.";
}

/** Anything unreadable or incomplete falls back to the simulated PR. */
export function parseReportPr(raw: unknown): ReportPr {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (r.mode === "hidden") return { ...AUTO_PR, mode: "hidden" };
  if (r.mode !== "manual") return AUTO_PR;
  const p: ReportPr = { mode: "manual", pct: typeof r.pct === "number" ? r.pct : null, basis: typeof r.basis === "string" ? r.basis.trim() : "" };
  return reportPrError(p) ? AUTO_PR : p;
}

/** A manual PR replaces the simulated one, and energy follows it. Hiding changes no number. */
export function applyReportPr(y: SolarYieldResult, p: ReportPr): SolarYieldResult {
  if (p.mode !== "manual" || p.pct === null || !(y.pr > 0)) return y;
  return { ...scaleEnergy(y, p.pct / 100 / y.pr), pr: p.pct / 100 };
}

/** Loss still needed after the listed ones to get from the simulated PR to the manual one. Negative when the manual PR is higher. */
export function unlistedLossPct(simPr: number, manualPct: number): number {
  return simPr > 0 ? (1 - manualPct / 100 / simPr) * 100 : 0;
}
