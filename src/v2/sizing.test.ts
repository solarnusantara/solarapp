import { describe, expect, it } from "vitest";
import type { PowerCalculatorData } from "../api";
import { calculatorOf } from "./calculator";
import { SIZING_DEFAULTS, daytimeShare, minimumBill, sizeSystems, sizingInputs, topologyOf } from "./sizing";

/** The bills on the sheet "1. LWBP Diketahui": June to November, 10 working hours. */
const BILLS = [[30, 2771.49], [31, 2825.43], [31, 2589.4], [30, 2519.87], [31, 2945], [30, 2298]];
function bills(x: Partial<PowerCalculatorData>, rows = BILLS, month: object = {}): PowerCalculatorData {
  const d = calculatorOf(null, null);
  rows.forEach(([workDays, kwh], i) => { d.months[i + 5] = { ...d.months[i + 5], workDays, kwhTotal: kwh, kwhLwbp: kwh, opHoursPerDay: 10, lwbpHoursPerDay: 10, ...month }; });
  return { ...d, ...x };
}
const near = (a: number | null, b: number) => expect(a).toBeCloseTo(b, 4);

describe("numbers of the workbook", () => {
  it("sheet 1 with the 4,4 kVA that is typed in cell C18", () => {
    const r = sizeSystems(bills({ installedKva: 4.4, tariffGroup: "I-2/TR" }), SIZING_DEFAULTS), s = r.systems!;
    near(r.perDay, 87.10843369); near(r.loadKw, 8.710843369); near(r.daytimePerDay, 69.68674695);
    near(s.onGrid.kwp, 4.301); near(s.onGrid.inverterKw, 3.74); near(s.onGrid.kwhPerMonth, 440.76648); expect(s.onGrid.modules).toBe(7);
    near(s.offGrid.kwp, 33.12655382); near(s.offGrid.batteryKwh, 120.9839357); near(s.offGrid.inverterKw, 28.80569897); expect(s.offGrid.modules).toBe(54);
    near(s.hybrid.kwp, 21.27190078); near(s.hybrid.batteryKwh, 36.2951807); near(s.hybrid.inverterKw, 18.49730503); expect(s.hybrid.modules).toBe(35);
    expect([r.minimumKwh, r.cappedByPln, r.basis]).toEqual([176, true, "LWBP"]);
  });
  it("gives the 17,63 kWp of its audit sheet once the real 41,5 kVA is used", () => {
    const r = sizeSystems(bills({ installedKva: 41.5, tariffGroup: "R-1/TR" }), SIZING_DEFAULTS);
    expect(r.systems!.onGrid.kwp).toBeCloseTo(17.63, 2);
    expect(r.cappedByPln).toBe(false);
  });
  it("sheet 2, without LWBP, held back by the minimum bill", () => {
    const rows = BILLS.map(([n]) => [n, n * 10.26]), r = sizeSystems(bills({ installedKva: 4.4, tariffGroup: "I-2/TR" }, rows, { kwhLwbp: 0, opHoursPerDay: 24 }), { ...SIZING_DEFAULTS, daytimePct: 80 }), s = r.systems!;
    near(s.onGrid.wantedKwp, 2.076428571); near(s.onGrid.kwp, 1.35843254); near(s.offGrid.kwp, 3.901785714); near(s.offGrid.inverterKw, 3.392857143);
    near(s.hybrid.wantedKwp, 2.505494505); near(s.hybrid.kwp, 1.393264143); near(s.hybrid.batteryKwh, 1.78125);
  });
});

describe("incomplete bills", () => {
  it("says what is missing instead of passing a limit nobody checked", () => {
    const r = sizeSystems(bills({}), SIZING_DEFAULTS);
    expect(r.missing).toEqual(["kva", "tariff"]);
    expect(r.minimumKwh).toBeNull();
    expect(sizeSystems(calculatorOf(null, null), SIZING_DEFAULTS).systems).toBeNull();
  });
  it("does not spread a 10-hour load over the 19 off-peak hours", () => {
    const a = sizeSystems(bills({}), SIZING_DEFAULTS), b = sizeSystems(bills({}, BILLS, { lwbpHoursPerDay: 19 }), SIZING_DEFAULTS);
    expect(b.loadKw).toBe(a.loadKw);
  });
  it("leaves no size when the use is under the minimum bill", () => {
    expect(sizeSystems(bills({ installedKva: 100, tariffGroup: "I3" }), SIZING_DEFAULTS).systems!.onGrid).toMatchObject({ kwp: 0, modules: 0 });
  });
  it("reads tariff classes however they are typed", () => {
    expect(["I3", "i-3/TM", "B 3", "P-2/TM", "R-1/TR", "B2", "I-4/TT", "", "industri"].map(minimumBill)).toEqual([true, true, true, true, false, false, false, null, null]);
    expect([10, 16, 24].map(daytimeShare)).toEqual([80, 50, 40]);
    expect(["On-Grid", "Off-Grid", "Hybrid", undefined].map(topologyOf)).toEqual(["onGrid", "offGrid", "hybrid", "onGrid"]);
  });
  it("keeps defaults for stored values that make no sense", () => {
    expect(sizingInputs({ settings: { sizing: { psh: 0, moduleWp: "x", selfUsePct: 90 } } } as any)).toEqual({ ...SIZING_DEFAULTS, selfUsePct: 90 });
  });
});
