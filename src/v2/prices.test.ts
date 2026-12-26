import { describe, expect, it } from "vitest";
import { mergeBoq, toStored, type BoqItem } from "./boq";
import { deriveDesign } from "./design";
import { designLines } from "./boq";
import { plant } from "./cad/plantFixture";
import { breaker, suggest, wantedPrices, type Quote } from "./prices";

const now = new Date("2026-12-23"), q = (price: number, date: string | null = null, product = "x"): Quote => ({ id: "a", product, vendor: "V", price, date });
describe("a price from vendor quotes", () => {
  it("prefers recent quotes over undated and old ones", () => {
    expect(suggest([q(1120320), q(1556250, "2026-01-07"), q(900000, "2024-01-01")], { now })).toMatchObject({ price: 1556250 });
    expect(suggest([q(10), q(30), q(20)], { now })).toMatchObject({ price: 20 });
  });
  it("is not moved by one odd price", () => expect(suggest([q(10), q(11), q(5000)], { now })!.price).toBe(11));
  it("leaves out module prices that are for a whole pallet", () => {
    expect(suggest([q(49_600_000)], { watts: 550, now })).toBeNull();
    expect(suggest([q(49_600_000), q(1_600_000)], { watts: 550, now })!.price).toBe(1_600_000);
  });
  it("takes a rail over per metre", () => expect(suggest([q(331250, null, "PLP Rail L4700 mm")], { stockM: 4.2, now })!.price).toBe(296011));
  it("says who quoted and when", () => expect(suggest([q(5, "2026-01-07")], { now })!.from).toMatch(/^V, Jan 2026$/));
  it("asks for an air circuit breaker where no moulded case one exists", () => { expect(breaker(400).kind).toBe("mccb"); expect(breaker(4000).kind).toBe("acb"); });
  it("asks for the breakers and cables of the design", () => {
    const l = plant(3), d = deriveDesign(l, null), w = wantedPrices(d, mergeBoq(designLines(d, l), []));
    expect(w.find((x) => x.id === "sync-ac-cable")).toMatchObject({ kind: "nyy4", size: d.solution!.acCable.sizeMm2 });
    expect(w.filter((x) => x.id.startsWith("sync-incomer")).every((x) => x.kind === "acb" && x.size! >= 1600)).toBe(true);
    expect(w.find((x) => x.id === "sync-mccb-315")).toMatchObject({ kind: "mccb", size: 315 });
  });
  it("keeps the source with the price, and drops both when the cable changes", () => {
    const line = { id: "sync-ac-cable", category: "Cable", description: "Kabel 150", specification: "", unit: "m", quantity: 10, from: "" };
    const stored = toStored(mergeBoq([line], [{ ...line, unitPrice: 5, priceFrom: "V, Jan 2026" } as BoqItem]));
    expect(mergeBoq([line], stored)[0]).toMatchObject({ unitPrice: 5, priceFrom: "V, Jan 2026" });
    const other = mergeBoq([{ ...line, description: "Kabel 95" }], stored)[0]; expect(other.unitPrice).toBe(0); expect(other.priceFrom).toBeUndefined();
  });
});
