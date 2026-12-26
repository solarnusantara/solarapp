import { describe, expect, it } from "vitest";
import type { SavedLayout } from "../engine/layoutStore";
import { fitStringLength, solveElectricalDesign } from "../electricalEngine";
import { deriveDesign } from "./design";
import { compass, shortName } from "./format";
import { LOSS_FIELDS, lossesOf } from "./losses";
import { pagesOf, reportMeta } from "./report";

const layout = (n: number, watts = 620, extra: object = {}) => ({
  settings: { tilt: 10, areaWidth: 90000, areaHeight: 90000, ...extra },
  segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: watts, moduleWidth: 1134, moduleHeight: 2382, visible: true,
    panels: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: (i % 40) * 1154, y: Math.floor(i / 40) * 2402, w: 1134, h: 2382 })) }],
}) as unknown as SavedLayout;

describe("inverter suggestion", () => {
  it.each([20, 60, 200, 450, 1200, 3000])("passes every check of its own for %i modules, or says it does not", (n) => {
    const d = deriveDesign(layout(n), null), failed = d.solution!.validations.filter((v) => v.status === "fail");
    expect(d.suggestionFits).toBe(failed.length === 0);
    if (n >= 200) expect(d.suggestionFits).toBe(true);
  });
  it("does not suggest a house inverter for a multi-megawatt site", () => {
    const d = deriveDesign(layout(20000), null);
    expect(d.dcKwp! / d.solution!.acNameplateKw).toBeLessThan(1.5);
  });
  it("fails when one inverter is overfull although the total fits", () => {
    const d = deriveDesign(layout(1200), null), c = { ...d.config!, manualModulesPerString: 20 };
    const s = solveElectricalDesign(d.panels, 620, 1134, 2382, 90000, 90000, c);
    const over = s.stringGroups.some((g) => g.stringCount > s.inverter.totalDcInputs);
    expect(s.validations.find((v) => v.id === "mppt-inputs")!.status).toBe(over ? "fail" : "pass");
  });
  it("lengthens strings only when inputs run out, and never past the limit", () => {
    expect(fitStringLength(15, 22, 8, [150], [12])).toBe(15);
    expect(fitStringLength(15, 22, 8, [240], [12])).toBe(20);
    expect(fitStringLength(15, 18, 8, [400], [12])).toBeLessThanOrEqual(18);
    expect(fitStringLength(15, 10, 8, [400], [12])).toBe(15);
  });
});

describe("loss assumptions", () => {
  const local = { soilingFlatPct: 9 } as any;
  it("uses the project over this browser", () => {
    const l = lossesOf(layout(1, 620, { losses: { soilingFlatPct: 2 } }), local);
    expect(l.condition.soilingFlatPct).toBe(2);
    expect([...l.own]).toEqual(["soilingFlatPct"]);
    expect(l.onlyHere).toBe(false);
  });
  it("says so when only this browser has them", () => {
    expect(lossesOf(layout(1), local)).toMatchObject({ onlyHere: true, condition: { soilingFlatPct: 9 } });
  });
  it("marks everything built-in when nobody set anything", () => {
    const l = lossesOf(layout(1), null);
    expect(l.own.size).toBe(0);
    for (const f of LOSS_FIELDS) expect(Number.isFinite((l.condition as any)[f.key])).toBe(true);
  });
});

describe("report and names", () => {
  it("keeps every row when a table is split", () => {
    const r = Array.from({ length: 50 }, (_, i) => i);
    expect(pagesOf(r, 12, 34).flat()).toEqual(r);
  });
  it("never invents a document number or approval", () => {
    expect(reportMeta(layout(1))).toEqual({ pr: { mode: "auto", pct: null, basis: "" }, hidden: [], co2: null, co2Source: "", cover: "", no: "", rev: "", status: "Draf", date: "", prepared: "", checked: "", approved: "" });
  });
  it("shortens imported names and names directions", () => {
    expect(shortName("Field 03 (SSW 196.722°, 20 modul)")).toBe("Field 03");
    expect(shortName("(tanpa nama)")).toBe("(tanpa nama)");
    expect([0, 359, 90, 197, -90, undefined].map(compass)).toEqual(["U", "U", "T", "S", "B", "-"]);
  });
});

describe("string sisa pada susunan otomatis", () => {
  // 7 MPPT with 3 inputs each.
  it("memilih panjang string yang memberi string pendek MPPT sendiri, atau yang menyisakan paling sedikit", () => {
    // 20 strings of 15 fill all 7 MPPTs, so the last 8 modules have none of their own; strings of 20 leave 2.
    const n = fitStringLength(15, 20, 6, [308, 282], [21, 21], [7, 7]);
    for (const m of [308, 282]) { const full = Math.floor(m / n), rest = m % n; expect(rest < 6 || full <= 18).toBe(true); }
    expect(fitStringLength(15, 20, 6, [282], [21], [7])).toBe(15); // 18 strings on six MPPTs, 12 modules alone on the seventh
  });
});
