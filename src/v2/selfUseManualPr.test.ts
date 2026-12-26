import { describe, expect, it } from "vitest";
import { pvTariff } from "../tariff";
import { HOURS_TEST, bell, building } from "./selfUseManualPr.fixture";
import { selfUse, totalOf } from "./load";
import { pvSaving, usedOf } from "./pvSaving";
import { selfUseFor } from "./useStudioData";

// Hitung ran at one PR, a person sets another. The hours of that run are not kept, so only a lower limit is certain.
const file = building(60), sun = bell(200), made = totalOf(sun), ran = selfUse(sun, 7, file);
const load = { id: "load-a", kwh: ran.loadKwh } as Parameters<typeof selfUseFor>[3];
const engine = { load_id: "load-a", output: { annual_p50_kwh: made, annual_self_consumed_kwh: ran.usedKwh } } as unknown as Parameters<typeof selfUseFor>[1];
const at = (f: number, id = "load-a") => selfUseFor({ p50Kwh: made * f } as Parameters<typeof selfUseFor>[0], engine, null, { ...load, id }, file);
const saving = (f: number) => {
  const s = pvSaving({ annualKwh: made * f, ...usedOf(at(f), {}), loadKwh: load.kwh, typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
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
    const s = pvSaving({ annualKwh: made, ...usedOf(null, {}), loadKwh: load.kwh, typed: 1000, pln: pvTariff("I-3", 555), battery: { state: "none" } });
    expect(s.state).toBe("missing");
  });
});
