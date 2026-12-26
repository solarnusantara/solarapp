import { describe, expect, it } from "vitest";
import type { Project } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import { boqCost, deckFacts, deckFlow, deckGaps, deckMeta, projectValue, type DeckInput } from "./deck";
import { deriveDesign } from "./design";
import type { Energy } from "./energy";
import { reportMeta } from "./report";
import { moduleFor, stepOf } from "./steps";

const layout = (settings: object = {}) => ({
  settings: { system: "Ground-mounted", tilt: 10, areaWidth: 68000, areaHeight: 68000, ...settings },
  electricalConfig: { manualModulesPerString: 20 },
  segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 625, moduleWidth: 1134, moduleHeight: 2382, visible: true,
    panels: Array.from({ length: 320 }, (_, i) => ({ id: i + 1, x: (i % 32) * 1154, y: Math.floor(i / 32) * 2402, w: 1134, h: 2382 })) }],
}) as unknown as SavedLayout;
const project = { id: "p", name: "Proyek uji", type: "Ground-mounted", capacity: 200, status: "Planning", updated: "", client_name: "PT Contoh", city: "Indramayu" } as Project;
const energy = {
  source: "hourly", weather: "NASA POWER 2024", p50Kwh: 320_400, specificYield: 1602, prPct: 86.3, ghi: 1857.9,
  monthlyKwh: [25, 22.1, 26, 26, 27, 26, 27, 29, 30.9, 29, 27, 25.4].map((x) => x * 1000),
} as Energy;
const input = (settings: object = {}, more: Partial<DeckInput> = {}): DeckInput => {
  const l = layout(settings);
  return { project, design: deriveDesign(l, project), energy, report: reportMeta(l), deck: deckMeta(l), saving: null, tariffGroup: "", supply: "", ...more };
};

describe("price of the proposal", () => {
  const row = (unitPrice: number, quantity: number | null = 10) => ({ id: "x", category: "", description: "", specification: "", unit: "pcs", quantity, unitPrice, riskPct: 10, from: "", auto: false });
  it("takes the typed price, then BoQ with margin, then capex", () => {
    const boq = boqCost([row(100)]);
    expect(boq.cost).toBeCloseTo(1100);
    expect(projectValue({ value: 5, marginPct: 20 }, boq, 9)).toEqual({ idr: 5, source: "manual" });
    // Margin is a share of the selling price, as in the ERP: 1.100 / 0,8.
    expect(projectValue({ value: null, marginPct: 20 }, boq, 9)!.idr).toBeCloseTo(1375);
    expect(projectValue({ value: null, marginPct: null }, null, 9)).toEqual({ idr: 9, source: "capex" });
  });
  it("never sells at cost or from an incomplete BoQ", () => {
    expect(projectValue({ value: null, marginPct: null }, boqCost([row(100)]), 0)).toBeNull();
    expect(projectValue({ value: null, marginPct: 20 }, boqCost([row(100), row(0)]), null)).toBeNull();
    expect(projectValue({ value: null, marginPct: 20 }, boqCost([row(100), row(5, null)]), null)).toBeNull();
    expect(projectValue({ value: null, marginPct: 20 }, boqCost([]), null)).toBeNull();
  });
  it("ignores stored values that are not numbers in range", () => {
    expect(deckMeta(layout({ deck: { value: "12", marginPct: 100, hidden: "x", title: 4 } }))).toMatchObject({ value: null, marginPct: null, hidden: [], title: "", brandClass: true });
  });
});

describe("text of the proposal", () => {
  it("says what the design and the simulation say", () => {
    const f = deckFacts(input({ report: { co2: 0.809 }, deck: { grid: "PLN 20 kV / 400 V" } }, { saving: { state: "ok", idr: 357_162_696, rate: 1114.74, basis: "", basisEn: "at the PLN tariff", engine: false }, tariffGroup: "I3" }));
    expect(f.title).toBe("PLTS GROUND MOUNTING 200 KWP - PT CONTOH");
    expect(f.system).toBe("SOLAR POWER PLANT ON GRID - GROUND MOUNTING");
    expect(Object.fromEntries(f.specs)).toMatchObject({ "PV Module (Tier 1)": "625 Wp", "Total PV Module": "320 pcs (17 string)", "Total Capacity PV": "200 kWp", Mounting: "Ground Mount (Tilt 10°)" });
    expect(f.electrical[2][1]).toBe("I3");
    const text = f.analysis.join(" ");
    expect(text).toContain("Performance Ratio of 86,3%");
    expect(text).toContain("320,4 MWh/year (P50) or ~26.700 kWh/month, equivalent to Rp 357.162.696/year");
    expect(text).toContain("September (30,9 MWh) and lowest in February (22,1 MWh), with an estimated carbon emission reduction of 259,2 ton");
  });
  it("writes strings times modules only when that is the whole array", () => {
    const i = input(), solution = { ...i.design.solution!, totalStrings: 16, chosenModulesPerString: 20 };
    expect(Object.fromEntries(deckFacts({ ...i, design: { ...i.design, solution } }).specs)["Total PV Module"]).toBe("320 pcs (16 string x 20)");
  });
  it("leaves out what nobody filled in", () => {
    const i = input({ report: { pr: { mode: "hidden" } }, deck: { brandClass: false } }), f = deckFacts(i), text = f.analysis.join(" ");
    expect(text).not.toMatch(/Rp|carbon|Performance|NaN|undefined|null/);
    expect(f.specs.map(([k]) => k).join()).not.toMatch(/Tier|Brand/);
    expect(f.electrical.map(([, v]) => v)).toEqual(["-", expect.stringContaining("kWp"), "-"]);
    expect(deckGaps({ facts: f, deck: i.deck, report: i.report, value: null, section: false, ground: true, sitePicture: false }).map((g) => g.id)).toEqual(["value", "no", "grid", "tariff", "saving", "co2", "section", "picture", "contact"]);
  });
});

describe("indicative route", () => {
  const base = { billsKwp: null, plnId: "", modules: 320, dcKwp: 200, energyMwh: 320.4, boq: { cost: 0, open: 3, lines: 9 }, value: null };
  it("skips the bills when only the location is known", () => expect(deckFlow(base).map((s) => s.state)).toEqual(["skip", "done", "open", "open"]));
  it("asks for the bills once there is a customer ID", () => expect(deckFlow({ ...base, plnId: "5123" })[0].state).toBe("open"));
  it("does not ask for a BoQ when the price came another way", () => expect(deckFlow({ ...base, billsKwp: 180, value: { idr: 1, source: "manual" } }).map((s) => s.state)).toEqual(["done", "done", "skip", "done"]));
  it("is a tab of the last step, and opens the report in the old interface", () => {
    expect(stepOf("proposal")?.id).toBe("hasil");
    expect(moduleFor("v1", "proposal")).toBe("report");
  });
});
