import { beforeEach, describe, expect, it } from "vitest";
import { loadProjectConditionSet, mountingTypeOf, saveProjectConditionSet } from "../gisSolarService";
import { reportEnergy, withOverrides, type Energy } from "../v2/energy";
import { lossesOf } from "../v2/losses";
import { cacheShared, sharedConditions, sharedOverrides, withConditions, withReport } from "./shared";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});
const energy: Energy = {
  source: "hourly", engineLabel: "", weather: "", ranAt: null, p50Kwh: 300000, specificYield: 1500, prPct: 80, poa: 1875, ghi: 1870, monthlyKwh: Array(12).fill(25000), heatmap: null,
  losses: [{ key: "temperature", label: "Suhu modul", deltaPct: -8, source: "", assumed: false }], totalLossPct: 20, pValues: [{ p: 50, kwh: 300000 }, { p: 90, kwh: 270000 }], sigmaPct: 5, sigmaSource: null,
} as Energy;

describe("shared report decisions", () => {
  it("keeps one project's conditions out of another", () => {
    saveProjectConditionSet("a", { soilingFlatPct: 9 });
    expect(loadProjectConditionSet("a").soilingFlatPct).toBe(9);
    expect(loadProjectConditionSet("b").soilingFlatPct).toBe(2.8);
  });
  it("round-trips conditions so both interfaces read the same losses", () => {
    const doc = withConditions({ settings: { report: { no: "X" } } }, { rackingType: "tilted", soilingFlatPct: 4, lidLossPct: 1.5 }, { lowLight: { value: 1, evidence: "uji" } });
    expect(doc.settings.report.no).toBe("X");
    expect(sharedConditions(doc)).toMatchObject({ rackingType: "tilted", soilingFlatPct: 4, lidLossPct: 1.5 });
    expect(lossesOf(doc as any, null).condition).toMatchObject({ rackingType: "tilted", soilingFlatPct: 4, lidLossPct: 1.5 });
    expect(sharedOverrides(doc)).toEqual({ lowLight: { value: 1, evidence: "uji" } });
    expect(cacheShared("p", doc)).toBe(true);
    expect(cacheShared("p", doc)).toBe(false);
    expect(loadProjectConditionSet("p").soilingFlatPct).toBe(4);
  });
  it("leaves a browser copy alone when the project has nothing stored", () => {
    saveProjectConditionSet("p", { soilingFlatPct: 7 });
    expect(cacheShared("p", withReport({}, { no: "1" }))).toBe(false);
    expect(loadProjectConditionSet("p").soilingFlatPct).toBe(7);
  });
  it("never cools a ground-mounted array like a flush roof", () => {
    expect(mountingTypeOf({ rackingType: "flush" }, true, 10)).toBe("ground");
    expect(mountingTypeOf({ rackingType: "flush" }, false, 10)).toBe("flush");
    expect(mountingTypeOf({}, false, 12)).toBe("tilted");
  });
  it("moves energy, P90 and months with a manual PR", () => {
    const e = reportEnergy(energy, { mode: "manual", pct: 76, basis: "tim" });
    expect(e.prPct).toBe(76);
    expect(e.p50Kwh).toBeCloseTo(285000);
    expect(e.pValues[1].kwh).toBeCloseTo(256500);
    expect(e.monthlyKwh[0]).toBeCloseTo(23750);
    expect(reportEnergy(energy, { mode: "hidden", pct: null, basis: "" })).toBe(energy);
  });
  it("applies a loss entered with evidence once", () => {
    const e = withOverrides(energy, { lowLight: { value: 2, evidence: "uji" }, soiling: { value: 5 } });
    expect(e.p50Kwh).toBeCloseTo(294000);
    expect(e.losses.at(-1)).toMatchObject({ key: "lowLight", deltaPct: -2, source: "uji" });
  });
});
