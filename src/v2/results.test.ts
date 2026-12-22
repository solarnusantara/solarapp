import { describe, expect, it } from "vitest";
import { boqCsv, boqTotals, mergeBoq, toStored, type BoqItem } from "./boq";
import { fitScale, letter, planDxf, type Plan } from "./drawings";
import { DEFAULT_ASSUMPTIONS, assumptionsFrom, economics } from "./economics";

const flat = { ...DEFAULT_ASSUMPTIONS, tariffIdr: 1000, escalationPct: 0, omPct: 0, degradationPct: 0, discountRatePct: 10, lifetimeYears: 10 };

describe("economics", () => {
  it("matches the annuity worked out by hand", () => {
    // Capex 6.144.567, 1.000.000 a year for 10 years: the ten-year annuity factor at 10% is 6,144567.
    const e = economics(1000, { ...flat, capexIdr: 6_144_567 });
    expect(e.npv!).toBeCloseTo(0, 0);
    expect(e.irrPct!).toBeCloseTo(10, 4);
    expect(e.paybackYears!).toBeCloseTo(6.144567, 6);
    expect(e.lcoe!).toBeCloseTo(614.4567, 6);
  });
  it("raises the tariff and wears the modules down year by year, O&M from capex", () => {
    const e = economics(1000, { ...flat, capexIdr: 1_000_000, escalationPct: 10, degradationPct: 5, omPct: 2 });
    expect(e.years[2].savings).toBeCloseTo(1000 * 0.95 ** 2 * 1000 * 1.1 ** 2, 6);
    expect(e.years[2].om).toBeCloseTo(20_000 * 1.21, 6);
  });
  it("gives no investment figures without capex, and no payback when it never pays back", () => {
    expect(economics(1000, flat)).toMatchObject({ npv: null, irrPct: null, paybackYears: null, lcoe: null });
    expect(economics(1000, { ...flat, capexIdr: 20_000_000 }).paybackYears).toBeNull();
  });
  it("keeps a stored zero but not a missing or absurd value", () => {
    expect(assumptionsFrom({ escalationPct: 0, tariffIdr: 0, lifetimeYears: 90 } as any)).toMatchObject({ escalationPct: 0, tariffIdr: 1114.74, lifetimeYears: 35, omPct: 1 });
  });
});

describe("bill of quantities", () => {
  const line = (id: string, description: string, quantity: number | null) => ({ id, category: "Mounting", description, specification: "", unit: "pcs", quantity, from: "Layout" });
  const stored = (id: string, description: string, unitPrice: number, quantity = 1, riskPct = 5): BoqItem => ({ id, category: "Mounting", description, specification: "", unit: "pcs", quantity, unitPrice, riskPct });
  it("takes quantities from the design and prices from people", () => {
    const rows = mergeBoq([line("sync-pv", "Modul A", 1200)], [stored("sync-pv", "Modul A", 2_000_000, 7)]);
    expect(rows[0]).toMatchObject({ quantity: 1200, unitPrice: 2_000_000, auto: true });
  });
  it("does not carry a price over to a different product", () => {
    expect(mergeBoq([line("sync-pv", "Modul B", 10)], [stored("sync-pv", "Modul A", 2_000_000)])[0].unitPrice).toBe(0);
  });
  it("keeps lines people added, and priced lines the design no longer has", () => {
    const rows = mergeBoq([line("sync-mt-mid", "Mid clamp", 4)], [stored("item-1", "Crane", 5e6), stored("sync-svc", "Instalasi", 0), stored("sync-gnd-lug", "Lug", 9000), stored("sync-old", "Kosong", 0)]);
    expect(rows.map((r) => r.id)).toEqual(["sync-mt-mid", "item-1", "sync-svc", "sync-gnd-lug"]);
    expect(mergeBoq([line("sync-mt-mid", "Mid clamp", 4)], toStored(rows))).toEqual(rows);
  });
  it("adds up with the reserve and counts only what is known", () => {
    expect(boqTotals([{ quantity: 10, unitPrice: 100, riskPct: 5 }, { quantity: null, unitPrice: 100 }, { quantity: 3, unitPrice: 0 }])).toEqual({ goods: 1000, risk: 50, beforeTax: 1050, priced: 2, counted: 2 });
  });
  it("cannot smuggle a formula into the spreadsheet", () => {
    expect(boqCsv([{ ...stored("x", '=HYPERLINK("a","b")', 1), from: "", auto: false } as any])).toContain(`"'=HYPERLINK(""a"",""b"")"`);
  });
});

describe("drawings", () => {
  const plan: Plan = { modules: [{ x: 0, y: 0, w: 1134, h: 2382, inverter: 0 }], blocks: [{ x: 0, y: 0, w: 1134, h: 2382, name: "A", modules: 1 }], keepouts: [], rails: [{ x1: 0, y1: 595.5, x2: 1134, y2: 595.5 }], inverters: [], panel: null, cables: [], bonds: [], posts: [], view: { x: 0, y: 0, w: 1, h: 1 }, box: { x: 0, y: 0, w: 60_650, h: 86_350 } };
  it("picks the smallest standard scale that fits the sheet", () => {
    expect(fitScale(plan.box)).toBe(400); // 86,35 m on 245 mm needs 1:352
    expect(fitScale({ x: 0, y: 0, w: 290 * 200, h: 10 })).toBe(200);
  });
  it("writes true millimetres with y upwards", () => {
    const pairs = planDxf(plan, "mounting").trimEnd().split("\r\n");
    expect(pairs.length % 2).toBe(0);
    const text = pairs.join("|");
    expect(text).toContain("VERTEX|8|PV_MODUL|10|1134|20|-2382|");
    expect(text).toContain("LINE|8|REL|10|0|20|-595.5|30|0|11|1134|21|-595.5|");
    expect(planDxf(plan, "layout")).not.toContain("REL");
  });
  it("letters blocks past Z", () => expect([0, 25, 26, 27, 52].map(letter)).toEqual(["A", "Z", "AA", "AB", "BA"]));
});
