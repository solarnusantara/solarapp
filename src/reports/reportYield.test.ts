import { describe, expect, it } from "vitest";
import type { HourlySimResponse } from "../api";
import { getDatasheetPdfUrl } from "../catalogForms";
import { AUTO_PR, applyLossOverrides, applyReportPr, parseReportPr, reportPrError, simResponseToYield, unlistedLossPct } from "./reportYield";

// The figures of the Indramayu report of 22 December 2026: 198.4 kWp, POA 1,880.7, PR 81.1%.
const POA = 1880.7, KWP = 198.4, PR = 0.811, KWH = KWP * POA * PR;
const sim = (hours = 8784) => ({
  hoursSimulated: hours, capacityKwp: KWP, ghiKwhM2: 1870.9, poaKwhM2: POA, energyAcKwh: KWH, specificYield: KWH / KWP, pr: PR, avgDaytimeTempC: 28.9, source: "NASA POWER 2024",
  losses: { iamPct: 2.5, soilingPct: 1.6, shadingPct: 1.8, temperaturePct: 7.2, mismatchPct: 1.2, lidPct: 1, dcWiringPct: 1.5, inverterEffPct: 1.7, clippingPct: 0, acWiringPct: 1, availabilityPct: 1, totalLossPct: 18.9 },
  monthly: Array.from({ length: 12 }, (_, i) => ({ month: String(i + 1), monthIndex: i + 1, ghiKwhM2: i === 1 ? 158.2 : 155, poaKwhM2: 156, energyAcKwh: KWH / 12, pr: PR, avgDaytimeTempC: 29, avgWeightedCellTempC: 50, clippingKwh: 0 })),
}) as unknown as HourlySimResponse;
const base = simResponseToYield(sim(), -6.39, 108.35, 1000);
const impliedPr = (y: typeof base) => (y.annualEnergyMwh * 1000) / (y.capacityKwp * y.annualPoaTotalKwhM2!);

describe("report yield", () => {
  it("divides February and the year by the days that were simulated", () => {
    expect(base.monthly[1].ghi).toBe(5.46);
    expect(base.annualGhi).toBe(5.11);
    expect(simResponseToYield(sim(8760), 0, 0).monthly[1].ghi).toBe(5.65);
  });

  it("lists losses that multiply to the PR", () => {
    const l = base.losses;
    const parts = [l.iam, l.soiling, l.shading, l.temperature, l.mismatch, l.lid, l.cabling, l.inverter, l.clipping, l.availability];
    expect(parts.reduce<number>((p, x) => p * (1 - x! / 100), 1)).toBeCloseTo(PR, 2);
  });

  it("moves energy and everything after it with a manual PR", () => {
    const y = applyReportPr(base, { mode: "manual", pct: 76, basis: "x" });
    expect(y.pr).toBe(0.76);
    expect(impliedPr(y)).toBeCloseTo(0.76, 3);
    expect(y.annualEnergyMwh).toBe(283.6);
    for (const k of ["p90EnergyMwh", "specificYield", "carbonOffsetTons", "annualSavingsIdr"] as const) expect(y[k]! / base[k]!).toBeCloseTo(76 / 81.1, 2);
    expect(y.monthly.reduce((s, m) => s + m.monthlyEnergyKwh, 0) / 1000).toBeCloseTo(283.6, 0);
    expect(y.annualGhiTotalKwhM2).toBe(base.annualGhiTotalKwhM2);
    expect(PR * (1 - unlistedLossPct(PR, 76) / 100)).toBeCloseTo(0.76, 6);
  });

  it("changes no number when the PR is hidden or automatic", () => {
    expect(applyReportPr(base, AUTO_PR)).toBe(base);
    expect(applyReportPr(base, { ...AUTO_PR, mode: "hidden" })).toBe(base);
  });

  it("needs a plausible PR and a reason", () => {
    expect(reportPrError({ mode: "manual", pct: 76, basis: " " })).toContain("dasar");
    expect(reportPrError({ mode: "manual", pct: 7.6, basis: "x" })).toContain("50");
    expect(reportPrError({ mode: "manual", pct: 76, basis: "-" })).toContain("dasar");
    expect(reportPrError({ mode: "manual", pct: 76, basis: "Tim Ops" })).toBeNull();
    expect(parseReportPr({ mode: "manual", pct: 76 })).toEqual(AUTO_PR);
    expect(parseReportPr(undefined)).toEqual(AUTO_PR);
    expect(parseReportPr({ mode: "manual", pct: 76, basis: "Tim Ops" })).toEqual({ mode: "manual", pct: 76, basis: "Tim Ops" });
  });

  it("keeps losses entered by hand that the simulation has no input for", () => {
    const y = applyLossOverrides(base, { lowLight: { value: 1.5 }, transformer: { value: 1 }, temperature: { value: 9 }, soiling: { value: 5 } });
    expect(y.pr).toBeCloseTo(PR * 0.985 * 0.99 * (0.91 / 0.928), 6);
    expect(y.losses).toMatchObject({ lowLight: 1.5, transformer: 1, temperature: 9, soiling: 1.6 });
    expect(impliedPr(y)).toBeCloseTo(y.pr, 3);
    expect(applyLossOverrides(base, {})).toBe(base);
  });

  it("finds the datasheet for every module it covers", () => {
    expect(getDatasheetPdfUrl("longi-lr8-66hgd-620 LR8-66HGD-620 Wp")).toContain("longi-lr8-66hgd-625m.pdf");
    expect(getDatasheetPdfUrl("LR8-66HGD-625M")).toContain("longi-lr8-66hgd-625m.pdf");
    expect(getDatasheetPdfUrl("LR8-66HGD-640M")).toBeNull();
  });
});
