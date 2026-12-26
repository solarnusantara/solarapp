import { describe, expect, it } from "vitest";
import { OLD_DEFAULT_TARIFF, PLN_TARIFFS, pvTariff, typedTariff } from "./tariff";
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
