import { describe, expect, it } from "vitest";
import { pvTariff } from "../tariff";
import { HOURS_TEST, bell, building } from "./selfUseManualPr.fixture";
import { DEFAULT_ASSUMPTIONS, economics } from "./economics";
import { reportEnergy, type Energy } from "./energy";
import { selfUse, totalOf } from "./load";
import { pvSaving, usedOf } from "./pvSaving";
import { selfUseFor } from "./useStudioData";

// Hitung ran at one PR, a person sets another. The hours of that run are not kept, so only a lower limit is certain.
const file = building(60), sun = bell(200), made = totalOf(sun), ran = selfUse(sun, 7, file);
const load = { id: "load-a", kwh: ran.loadKwh } as Parameters<typeof selfUseFor>[3];
const engine = { load_id: "load-a", output: { annual_p50_kwh: made, annual_self_consumed_kwh: ran.usedKwh } } as unknown as Parameters<typeof selfUseFor>[1];
const at = (f: number, id = "load-a") => selfUseFor({ p50Kwh: made * f } as Parameters<typeof selfUseFor>[0], engine, null, { ...load, id }, file);
const saving = (f: number) => {
  const s = pvSaving({ annualKwh: made * f, ...usedOf(at(f), { p50Kwh: made * f }, load), typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
  if (s.state !== "ok") throw new Error(s.why);
  return s;
};

describe("on-site use at a PR set by hand", () => {
  it("has a case where part is exported", () => { expect(sun).toHaveLength(HOURS_TEST); expect(ran.share).toBeLessThan(0.95); });

  it("never counts more than the real match by the hour", () => {
    for (const f of [0.4, 0.7, 0.9, 1, 1.05, 1.25, 1.6]) {
      const real = selfUse(sun.map((v) => v * f), 7, file), s = at(f)!;
      expect(s.usedKwh).toBeLessThanOrEqual(real.usedKwh + 1e-3);
      expect(s.usedKwh + s.exportKwh).toBeCloseTo(made * f, 3);
    }
  });

  it("does not raise the saving when the PR is raised, and says the share is a lower limit", () => {
    expect(saving(1.25).idr).toBeCloseTo(saving(1).idr, 0);
    expect(saving(1.25).basis).toContain("batas bawah");
    expect(saving(1).basis).not.toContain("batas bawah");
  });

  it("prints no money when the load file was never matched", () => {
    expect(at(1, "load-b")).toBeNull();
    const s = pvSaving({ annualKwh: made, ...usedOf(null, { p50Kwh: made }, load), typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
    expect(s.state).toBe("missing");
  });

  it("prints no money either when zero export cut the production to another load", () => {
    const s = pvSaving({ annualKwh: made, ...usedOf(null, { p50Kwh: made, exportCutKwh: 5000 }, load), typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
    expect(s.state).toBe("missing");
  });

  it("keeps the used energy of Hitung when zero export cut it and the PR is raised, in the first year of the table too", () => {
    const money = (pct: number) => {
      const e = reportEnergy({ p50Kwh: made, prPct: 68, specificYield: 1, monthlyKwh: [], pValues: [], losses: [], heatmap: null, exportCutKwh: 5000 } as unknown as Energy, { mode: "manual", pct, basis: "uji" });
      const s = pvSaving({ annualKwh: e.p50Kwh, ...usedOf(null, e, null), typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
      if (s.state !== "ok") throw new Error(s.why);
      expect(economics(e.p50Kwh, { ...DEFAULT_ASSUMPTIONS, tariffIdr: s.rate }, s.share).years[0].savings).toBeCloseTo(s.idr, 2);
      return s;
    };
    expect(money(85).idr).toBeCloseTo(made * 1000, 0);
    expect(money(85).basis).toContain("batas bawah");
    expect(money(68).basis).not.toContain("batas bawah");
    expect(money(50).idr).toBeCloseTo((made * 1000 * 50) / 68, 0);
  });
});
