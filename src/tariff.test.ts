import { describe, expect, it } from "vitest";
import { K_DEFAULT, K_RANGE, PLN_TARIFFS, pvTariff, scheduleProblem, type EngineRates, OLD_DEFAULT_TARIFF, typedTariff } from "./tariff";
import table from "./tariff.table.json";
import { assumptionsFrom, priced } from "./v2/economics";

describe("PLN tariff table", () => {
  it("prices a PV kWh at LWBP, or the single price, never at the kVArh price", () => {
    expect(pvTariff("I3/TM", 555)).toMatchObject({ rate: 1035.78, basis: "golongan I-3, blok LWBP" });
    expect(pvTariff("b-2", 0)).toMatchObject({ rate: 1444.7, basis: "golongan B-2, tarif tunggal" });
    expect(PLN_TARIFFS.some((r) => r.lwbp === OLD_DEFAULT_TARIFF)).toBe(false);
  });
  it("says what is missing instead of picking a price", () => {
    expect(pvTariff("", 100)).toMatchObject({ rate: null, missing: "golongan" });
    expect(pvTariff("R-1", 0)).toMatchObject({ rate: null, missing: "daya" });
    expect(pvTariff("R-1", 1.3)).toMatchObject({ rate: 1444.7 });
    expect(pvTariff("R-1", 0.45)).toMatchObject({ rate: null, missing: "tabel" });
    expect(pvTariff("I-2", 50)).toMatchObject({ rate: null, missing: "tabel" });
  });
  it("keeps a typed price and drops the old automatic one", () => {
    expect([typedTariff(1250), typedTariff(OLD_DEFAULT_TARIFF), typedTariff(0), typedTariff(undefined)]).toEqual([1250, null, null, null]);
    const old = assumptionsFrom({ tariffIdr: OLD_DEFAULT_TARIFF } as any);
    expect(old).toMatchObject({ tariffIdr: null, replaced: true });
    expect(priced(old, pvTariff("I-3", 555))?.tariffIdr).toBe(1035.78);
    expect(priced(old, pvTariff("", 555))).toBeNull();
  });
});

describe("the checked-in PLN table", () => {
  // tariff.table.json is the copy of page 1 of the document; the engine's tariff test holds the same numbers.
  it("is exactly what the app prices with", () => {
    expect(PLN_TARIFFS.map((r) => ({ ...r, va: r.va.map((v) => (v === Infinity ? null : v)) }))).toEqual(table.rows);
    expect([K_DEFAULT, ...K_RANGE]).toEqual([table.k.assumed, table.k.min, table.k.max]);
  });
});

describe("class against contracted power", () => {
  it("asks which one is wrong, for one-row classes too", () => {
    const b2 = pvTariff("B-2", 555);
    expect(b2.rate).toBeNull();
    expect(b2.rate === null && b2.why).toMatch(/B-2 untuk daya 6\.600 sampai 200\.000 VA.*555\.000 VA/);
    expect(pvTariff("I-3", 100).rate).toBeNull();
    expect(pvTariff("B-2", 0).rate).toBe(1444.7);
  });
});

describe("the engine's schedule against the table", () => {
  const s = (p: Partial<EngineRates>): EngineRates => ({ lwbp_rate_idr_per_kwh: null, flat_rate_idr_per_kwh: null, wbp_rate_idr_per_kwh: null, k_factor_wbp: null, wbp_hours: [], kvarh_price_idr_per_kvarh: null, ...p });
  const wbp = [17, 18, 19, 20, 21], i3 = s({ lwbp_rate_idr_per_kwh: 1035.78, wbp_rate_idr_per_kwh: 1553.67, k_factor_wbp: 1.5, wbp_hours: wbp, kvarh_price_idr_per_kvarh: 1035.78 });
  it("refuses the old R-1 and I-4 rows", () => {
    expect(scheduleProblem("R-1", 0.9, [s({ flat_rate_idr_per_kwh: 1699.53 })], 1.5, false)).toMatch(/1\.699,53.*1\.352/);
    expect(scheduleProblem("I-4", 30_000, [s({ lwbp_rate_idr_per_kwh: 996.74, wbp_rate_idr_per_kwh: 1196.09, wbp_hours: wbp })], 1.5, false)).toMatch(/WBP/);
    expect(scheduleProblem("I-4", 30_000, [s({ lwbp_rate_idr_per_kwh: 996.74, kvarh_price_idr_per_kvarh: 996.74 })], 1.5, true)).toBeNull();
  });
  it("looks at the kVArh price only when it priced the bill, and at K as the run used it", () => {
    expect(scheduleProblem("I-3", 555, [i3], 1.5, false)).toBeNull();
    expect(scheduleProblem("I-3", 555, [i3], 1.5, true)).toMatch(/kVArh/);
    expect(scheduleProblem("I-3", 555, [i3], 1.7, false)).toMatch(/WBP/);
    expect(scheduleProblem("I-3", 555, [], 1.5, false)).toMatch(/tidak bisa diperiksa/);
  });
});
