import { describe, expect, it } from "vitest";
import type { HourlySimResponse, Project } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import { DEFAULT_CONDITION_PRESETS } from "../gisSolarService";
import p90 from "../reports/fixtures/helioPvsystP90.json";
import { buildSimRequest, deriveDesign } from "./design";
import { energyFromEngine, energyFromHourly } from "./energy";
import { resolveUi } from "./flag";
import { num, rupiah, signedPct } from "./format";
import { moduleFor, nextStep, stepOf } from "./steps";
import { LOSS_FIELDS } from "./losses";
import { collectWarnings } from "./warnings";

const all = new Set<string>(LOSS_FIELDS.map((f) => f.key));

const preset = DEFAULT_CONDITION_PRESETS.tropical_flush;
const project: Project = { id: "p", name: "P", type: "Rooftop", capacity: 999, status: "Planning", updated: "" };
const panels = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, x: (i % 20) * 1154, y: Math.floor(i / 20) * 2402, w: 1134, h: 2382 }));
const seg = (id: string, n: number, azimuth: number, from = 1): any => ({ id, name: id, tilt: 10, azimuth, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, panels: panels(n, from) });
const layout = (x: Partial<SavedLayout> & Record<string, unknown> = {}): SavedLayout => ({
  settings: { tilt: 10, areaWidth: 160000, areaHeight: 120000 }, segments: [seg("a", 80, 196.7), seg("b", 80, 16.7, 81)],
  site: { coordinates: { lat: -6.96, lng: 110.33 }, address: "" } as any, ...x,
});
const sim: HourlySimResponse = {
  ok: true, source: "", weatherYear: 2024, hoursSimulated: 8784, capacityKwp: 99.2, inverterAcKw: 90, ghiKwhM2: 1800, poaKwhM2: 1782, energyAcKwh: 100000, energyAcMwh: 100,
  specificYield: 1008, pr: 0.8, avgDaytimeTempC: 30, avgWeightedCellTempC: 50,
  losses: { iamPct: 2, soilingPct: 4.5, shadingPct: 1.8, temperaturePct: 8, mismatchPct: 1.2, lidPct: 1, dcWiringPct: 1.5, inverterEffPct: 1.6, clippingPct: 0, acWiringPct: 1, availabilityPct: 1, totalLossPct: 20 },
  monthly: Array.from({ length: 12 }, (_, i) => ({ month: "", monthIndex: i + 1, ghiKwhM2: 150, poaKwhM2: 150, energyAcKwh: 8000 + i, pr: 0.8, avgDaytimeTempC: 30, avgWeightedCellTempC: 50, clippingKwh: 0 })),
  heatmap12x24: [], assumptions: {} as any,
};

describe("interface flag", () => {
  it("prefers the URL, then the stored choice, then the default", () => {
    expect(resolveUi("?ui=v2", "v1", "v1")).toBe("v2");
    expect(resolveUi("", "v2", "v1")).toBe("v2");
    expect(resolveUi("?ui=zzz", "nope", "v1")).toBe("v1");
  });
});

describe("routes", () => {
  it("opens the closest screen of the other interface", () => {
    expect(moduleFor("v1", "energy")).toBe("report");
    expect(moduleFor("v1", "electrical")).toBe("layout");
    expect(moduleFor("v2", "electrical")).toBe("string");
    expect(moduleFor("v2", "report")).toBe("report");
  });
  it("walks the four steps", () => {
    expect(stepOf("cable")?.id).toBe("listrik");
    expect(nextStep("cable")?.id).toBe("hasil");
    expect(nextStep("boq")).toBeNull();
    expect(stepOf("components")).toBeNull();
  });
});

describe("format", () => {
  it("uses Indonesian separators and a dash for missing values", () => {
    expect(num(1330.1, 1)).toBe("1.330,1");
    expect(num(null)).toBe("-");
    expect(num(NaN)).toBe("-");
    expect(signedPct(-3)).toBe("−3,0 %");
    expect(signedPct(-0.01)).toBe("0,0 %");
    expect(rupiah(1.02e9)).toBe("Rp 1,02 M");
  });
});

describe("design from layout", () => {
  it("counts visible segments and groups planes", () => {
    const d = deriveDesign(layout(), project);
    expect(d.modules).toBe(160);
    expect(d.dcKwp).toBeCloseTo(99.2, 6);
    expect(d.planes).toHaveLength(2);
    expect(d.solution?.totalModules).toBe(160);
    expect(d.inverterChosen).toBe(false);
  });
  it("treats azimuths a fraction of a degree apart as one direction, also across north", () => {
    const d = deriveDesign(layout({ segments: [seg("a", 10, 196.722), seg("b", 10, 196.1, 11), seg("c", 10, 359.5, 21), seg("d", 10, 0.4, 31)] }), project);
    expect(d.planes.map((p) => p.modules)).toEqual([20, 20]);
  });
  it("does not pass the typed project capacity off as a design result", () => {
    const d = deriveDesign(null, project);
    expect(d.dcKwp).toBeNull();
    expect(d.solution).toBeNull();
    expect(d.coords).toBeNull();
  });
  it("asks for a simulation only when location and modules exist", () => {
    expect(buildSimRequest(deriveDesign(layout({ site: null }), project), preset)).toBeNull();
    expect(buildSimRequest(deriveDesign(layout({ segments: [] }), project), preset)).toBeNull();
    expect(buildSimRequest(deriveDesign(layout(), project), preset)).toMatchObject({ capacityKwp: 99.2, tiltDeg: 10, azimuthDeg: 196.7, soilingPct: preset.soilingFlatPct, mountingType: "flush", weatherYear: 2024 });
  });
});

describe("energy", () => {
  it("reads the hourly simulation and marks assumed losses", () => {
    const e = energyFromHourly(sim, preset, new Set())!;
    expect(e.prPct).toBeCloseTo(80);
    expect(e.losses.find((l) => l.key === "poa")!.deltaPct).toBeCloseTo(-1);
    expect(e.losses.find((l) => l.key === "soiling")).toMatchObject({ deltaPct: -4.5, assumed: true });
    expect(e.losses.find((l) => l.key === "temperature")!.assumed).toBe(false);
    expect(e.sigmaPct).toBeCloseTo(5.59, 2);
    expect(e.pValues.find((p) => p.p === 90)!.kwh).toBeCloseTo(92836, -1);
  });
  it("leaves P75 to P99 empty when no uncertainty is known", () => {
    const e = energyFromHourly(sim, { ...preset, weatherVariabilityPct: undefined, systemVariabilityPct: undefined }, all)!;
    expect(e.pValues.filter((p) => p.kwh !== null).map((p) => p.p)).toEqual([50]);
  });
  it("reads a real engine loss tree without the unmodelled stages", () => {
    const e = energyFromEngine({ engine_version: "0.26.0", ran_at: "", output: { ...p90, annual_p50_kwh: p90.uncertainty.p50_kwh } } as any)!;
    expect(e.source).toBe("engine");
    expect(e.losses.some((l) => l.key === "transformer_power")).toBe(false);
    expect(e.pValues.find((p) => p.p === 90)!.kwh).toBeCloseTo(937806.97, 1);
    expect(energyFromEngine(null)).toBeNull();
  });
});

describe("warnings", () => {
  const ids = (l: SavedLayout | null, saved = true) => {
    const design = deriveDesign(l, project);
    return collectWarnings({ shading: { state: "none" }, design, energy: l ? energyFromHourly(sim, preset, saved ? all : new Set()) : null, energyFailed: false, losses: { condition: preset, own: saved ? all : new Set(), onlyHere: false } }).map((w) => w.id);
  };
  it("lists what is really missing", () => {
    expect(ids(null)).toEqual(["coords", "layout"]);
    expect(ids(layout(), false)).toEqual(expect.arrayContaining(["module", "inverter", "conditions"]));
    expect(ids(layout())).not.toContain("conditions");
  });
});
