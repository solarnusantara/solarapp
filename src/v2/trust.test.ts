import { describe, expect, it } from "vitest";
import type { Project } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import { modulesIn } from "../pv/pick";
import { stepInfo, withApproval } from "./approval";
import { billsOf, calculatorCsv, calculatorOf, parseNumber, pastedValues } from "./calculator";
import { SIZING_DEFAULTS, sizeSystems } from "./sizing";
import { buildSimRequest, deriveDesign, guessModule } from "./design";
import { localDate, localName } from "./format";
import { mountingInputs, railRuns, takeoff } from "./mounting";
import { DEFAULT_CONDITION_PRESETS } from "../gisSolarService";
import { planeShade, shadingOf, sunAt } from "./shading";
import { DEFAULT_MEMBER, roofLoads } from "./structure";

const project: Project = { id: "p", name: "P", type: "Rooftop", capacity: 0, status: "Planning", updated: "" };
const panels = (n: number, from = 1, dy = 0) => Array.from({ length: n }, (_, i) => ({ id: from + i, x: (i % 20) * 1154, y: dy + Math.floor(i / 20) * 2402, w: 1134, h: 2382 }));
const seg = (id: string, n: number, azimuth: number, from = 1, dy = 0): any => ({ id, name: id, tilt: 10, azimuth, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, panels: panels(n, from, dy) });
const layout = (x: Record<string, unknown> = {}): SavedLayout => ({ settings: { tilt: 10 }, segments: [seg("a", 60, 180), seg("b", 20, 0, 61, 9000)], site: { coordinates: { lat: -6.96, lng: 110.33 } }, ...x }) as any;
const box = (heightM?: number, label = "Tandon") => ({ id: 1, x: 4000, y: -3000, w: 3000, h: 2000, heightM, label });

describe("selection rectangle", () => {
  it("takes every module it touches, in visible segments only", () => {
    const segments = [seg("a", 40, 0), { ...seg("b", 40, 0, 41), visible: false }];
    expect(modulesIn(segments, { x: 100, y: 100, w: 1200, h: 200 })).toEqual([1, 2]);
    expect(modulesIn(segments, { x: -500, y: -500, w: 100, h: 100 })).toEqual([]);
  });
});

describe("shade from obstacles", () => {
  it("puts the June sun in the north and the December sun in the south at Semarang", () => {
    const june = sunAt(-7, 172, 12.01).azimuth, december = sunAt(-7, 355, 12.01).azimuth;
    expect(Math.min(june, 360 - june)).toBeLessThan(2);
    expect(Math.abs(december - 180)).toBeLessThan(2);
    expect(sunAt(-7, 80, 8).azimuth).toBeLessThan(180);
  });
  it("shades more with a higher obstacle, and nothing below the modules", () => {
    const at = (heightM: number) => planeShade(panels(60), [{ x: 4000, y: -3000, w: 3000, h: 2000, heightM }], -7, 0);
    const sum = (h: number) => at(h).beam.flat().reduce((a, b) => a + b, 0);
    expect(sum(0)).toBe(0);
    expect(sum(4)).toBeGreaterThan(sum(1));
    expect(at(4).diffuse).toBeGreaterThan(0);
    expect(at(4).diffuse).toBeLessThan(1);
  });
  it("asks for the height instead of assuming one", () => {
    const of = (l: SavedLayout) => shadingOf(l, deriveDesign(l, project));
    expect(of(layout())).toEqual({ state: "none" });
    expect(of(layout({ obstacles: [box()] }))).toEqual({ state: "need", missing: ["Tandon"] });
    expect(of(layout({ obstacles: [box(5, "Pohon")] }))).toMatchObject({ state: "need", missing: ["Tinggi atap di Survey"] });
    expect(of(layout({ obstacles: [box(3)] })).state).toBe("ok");
  });
});

describe("roof directions", () => {
  it("sends each direction with its own capacity", () => {
    const l = layout({ obstacles: [box(3)] }), d = deriveDesign(l, project), s = shadingOf(l, d), cond = DEFAULT_CONDITION_PRESETS.tropical_flush;
    const plain = buildSimRequest(d, cond, null)!, shaded = buildSimRequest(d, cond, s.state === "ok" ? s.planes : null)!;
    expect(plain.planes!.map((p) => [p.azimuthDeg, Math.round(p.kwp * 10) / 10])).toEqual([[180, 37.2], [0, 12.4]]);
    expect(plain.planes![0].beamShade).toBeUndefined();
    expect(shaded.planes![0].beamShade).toHaveLength(12);
  });
  it("marks a module nobody picked as a guess", () => {
    const d = deriveDesign(layout(), project);
    expect(d.moduleChosen).toBe(false);
    const g = guessModule(620, 1134, 2382);
    if (g) expect(d.module?.id).toBe(g.id);
  });
});

describe("approval", () => {
  const data = (l: SavedLayout, design = deriveDesign(l, project)): any => ({ layout: l, design, energy: null, warnings: [] });
  it("keeps filled in and approved apart, and notices a later change", () => {
    const l = layout();
    expect(stepInfo(data(l)).layout.state).toBe("filled");
    expect(stepInfo(data(l)).hasil.state).toBe("empty");
    const ok = withApproval(l, "layout", { by: "Dewi", at: "2026-12-22T03:00:00Z", key: stepInfo(data(l)).layout.key });
    expect(stepInfo(data(ok)).layout.state).toBe("approved");
    expect(stepInfo(data(ok)).lokasi.state).toBe("filled");
    const moved = { ...ok, segments: [seg("a", 59, 180), (ok.segments as any)[1]] } as SavedLayout;
    expect(stepInfo(data(moved)).layout.state).toBe("changed");
    expect(stepInfo(data(withApproval(ok, "layout", null))).layout.state).toBe("filled");
  });
});

describe("roof loads", () => {
  const l = layout(), d = deriveDesign(l, project);
  const run = (mounting: object, member: object = {}, q: number | null = null) => {
    const m = { ...mountingInputs(l), ...mounting };
    return roofLoads({ modules: 80, moduleKg: 33, areaM2: 200, takeoff: takeoff(railRuns(d.panels), m), mounting: m, q, member: { ...DEFAULT_MEMBER, ...member } });
  };
  it("gives no total while the rail weight is unknown", () => {
    const r = run({ railKgPerM: null });
    expect(r.moduleDead).toBeCloseTo((33 * 80 * 9.80665) / 1000 / 200, 6);
    expect([r.dead, r.totalKn, r.perSupportKn, r.stressMpa]).toEqual([null, null, null, null]);
  });
  it("checks the purlin as a simple beam", () => {
    const r = run({ railKgPerM: 0.8, supportSpacingM: 1.2 }, { purlinSpacingM: 1.2, purlinSpanM: 6, wCm3: 50, iCm4: 375 });
    const w = r.dead! * 1.2;
    expect(r.momentKnm).toBeCloseTo((w * 36) / 8, 9);
    expect(r.stressMpa).toBeCloseTo((r.momentKnm! * 1e6) / 50e3, 6);
    expect(r.deflectionMm).toBeCloseTo((5 * w * 6000 ** 4) / (384 * 200000 * 375e4), 6);
    expect(r.deflectionLimitMm).toBe(25);
    expect(r.perSupportKn! * takeoff(railRuns(d.panels), { ...mountingInputs(l), railKgPerM: 0.8, supportSpacingM: 1.2 }).supports!).toBeCloseTo(r.totalKn!, 6);
  });
  it("takes 0,9 of the dead load off the wind uplift", () => {
    const r = run({ railKgPerM: 0.8, supportSpacingM: 1.2 }, { upliftCoef: 1.5 }, 0.6);
    expect(r.upliftKn! / r.perSupportKn!).toBeCloseTo((0.6 * 1.5 * 200 - 0.9 * r.totalKn!) / r.totalKn!, 6);
  });
});

describe("calculator", () => {
  it("reads numbers as Excel and PLN bills write them", () => {
    expect(["125.000", "1.234,5", "1,234.5", "125,000", "1234", "0,75", "12.5", "Rp 1.500.000"].map(parseNumber)).toEqual([125000, 1234.5, 1234.5, 125000, 1234, 0.75, 12.5, 1500000]);
    expect(pastedValues("125.000\n130.000\t98.500")).toEqual([125000, 130000, 98500]);
  });
  it("prefers the off-peak bill and never divides by zero", () => {
    const d = calculatorOf(null, project);
    expect(sizeSystems(d, SIZING_DEFAULTS)).toMatchObject({ systems: null, basis: null });
    expect(billsOf(d).filled).toBe(0);
    d.months[0] = { ...d.months[0], kwhTotal: 37200, kwhLwbp: 29450 };
    d.months[1] = { ...d.months[1], kwhTotal: 100, workDays: 0 };
    const r = sizeSystems(d, SIZING_DEFAULTS);
    // 29.450 kWh in 31 days of 12 hours; the month without working days is left out.
    expect([r.months[0]!.perDay, r.basis, r.months[1]]).toEqual([1200, "LWBP", null]);
    expect(r.months[0]!.loadKw).toBeCloseTo(950 / 12);
    expect(calculatorCsv(d, r).split("\r\n")).toHaveLength(13);
  });
});

describe("words", () => {
  it("translates automatic names and dates only", () => {
    expect(localDate("22 Dec 2026")).toBe("22 Des 2026");
    expect(localDate("kemarin")).toBe("kemarin");
    expect(localName("Gudang Timur")).toBe("Gudang Timur");
  });
});
