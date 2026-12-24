import { describe, expect, it } from "vitest";
import type { SavedLayout } from "../engine/layoutStore";
import { deriveDesign, type StudioDesign } from "./design";
import { acVoltage, cableCsv, inverterRows, nextUp, peSizeMm2, protection, BREAKERS_A } from "./electrical";

const panels = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, x: (i % 20) * 1154, y: Math.floor(i / 20) * 2402, w: 1134, h: 2382 }));
const layout = (n: number, electricalConfig?: object) => ({
  settings: { tilt: 10, areaWidth: 60000, areaHeight: 40000 }, electricalConfig,
  segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2382, visible: true, panels: panels(n) }],
}) as unknown as SavedLayout;
const design = (n = 200, cfg?: object) => deriveDesign(layout(n, cfg), null);

describe("electrical tables", () => {
  it("accounts for every string and every module", () => {
    const d = design(), rows = inverterRows(d);
    expect(rows.reduce((a, r) => a + r.strings, 0)).toBe(d.solution!.totalStrings);
    expect(rows.reduce((a, r) => a + r.modules, 0)).toBe(200);
    for (const r of rows) expect(r.mppt.reduce((a, m) => a + m.strings, 0)).toBe(r.strings);
  });
  it("flags an MPPT with more strings than inputs", () => {
    const d = design(400, { inverterId: design().solution!.inverter.id, inverterCount: 1, manualModulesPerString: 8 });
    expect(inverterRows(d)[0].mppt.some((m) => m.check === "error")).toBe(true);
  });
  it("measures the AC length from the proposed place, or from where the panel was put", () => {
    expect(inverterRows(design())[0]).toMatchObject({ acCheck: "ok" });
    const near = inverterRows(design())[0], r = inverterRows(design(200, { mdpPin: { id: "m", label: "MDP", x: 0, y: 0 } }))[0];
    expect(near.acLengthM).toBeGreaterThanOrEqual(5);
    expect(r.acLengthM).toBeGreaterThan(near.acLengthM);
    expect(r.acDropPct).toBeGreaterThan(0);
  });
  it("is empty without modules", () => {
    const d = deriveDesign(null, null);
    expect(inverterRows(d)).toEqual([]);
    expect(protection(d, [], 0)).toBeNull();
  });
});

describe("protection", () => {
  const withFuse = (d: StudioDesign, maxSeriesFuse: number | undefined, isc = 14): StudioDesign => ({ ...d, solution: { ...d.solution!, moduleSpec: { ...d.solution!.moduleSpec, maxSeriesFuse, isc } } });
  const rowsWith = (d: StudioDesign, strings: number) => inverterRows(d).map((r) => ({ ...r, mppt: [{ mppt: 1, strings, modules: 0, longest: 1, shortest: 1, impA: 0, check: "ok" as const }] }));
  it("picks the next standard breaker above 1.25 Ib", () => {
    expect(nextUp(BREAKERS_A, 300.6)).toBe(315);
    expect(nextUp(BREAKERS_A, 315)).toBe(315);
    expect(nextUp(BREAKERS_A, 99999)).toBeNull();
  });
  it("needs a string fuse only when reverse current exceeds the module limit", () => {
    const d = withFuse(design(), 25);
    expect(protection(d, rowsWith(d, 2), 0)!.dc[0]).toMatchObject({ value: 17.5, picked: "Tidak perlu", check: "ok" });
    expect(protection(d, rowsWith(d, 3), 0)!.dc[0]).toMatchObject({ value: 35, picked: "gPV 25 A", check: "ok" });
  });
  it("asks for data instead of guessing", () => {
    const d = withFuse(design(), undefined), p = protection(d, inverterRows(d), 0)!;
    expect(p.dc[0]).toMatchObject({ picked: null, check: "need" });
    expect(p.ac.find((r) => r.item === "Kapasitas putus")).toMatchObject({ value: null, check: "need" });
    expect(p.earth.find((r) => r.item === "Elektroda bumi")!.check).toBe("need");
  });
  it("sizes the protective conductor by IEC 60364-5-54", () => {
    expect([10, 25, 35, 150, 185].map(peSizeMm2)).toEqual([10, 16, 16, 95, 95]);
  });
  it("reads the AC voltage from the catalogue label", () => {
    expect(acVoltage("400 Vac 3-Ph (3W+N+PE)")).toBe(400);
    expect(acVoltage(undefined)).toBeNull();
  });
  it("exports one DC and one AC line per inverter", () => {
    const d = design(), rows = inverterRows(d);
    expect(cableCsv(d, rows).split("\n")).toHaveLength(1 + rows.length * 2);
  });
});
