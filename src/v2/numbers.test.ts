import { energyFromEngine } from "./energy";
import { describe, expect, it } from "vitest";
import type { SavedLayout } from "../engine/layoutStore";
import { designKey, engineNote } from "../engine/designKey";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { onRoof, planScale } from "../pv/slope";
import { overlap } from "../pv/turned";
import { moduleAreaStats } from "../reports/layoutGeometry";
import { deckGaps } from "./deck";
import { deriveDesign } from "./design";
import { fill, follow, rectOf, type Pt } from "./draft";
import { inverterRows } from "./electrical";
import { readNumber } from "./LayoutFrame";
import { starterLayout } from "./quickStart";
import { collectWarnings } from "./warnings";
import { reportMeta } from "./report";

const box = (x: number, y: number, w: number, h: number): Pt[] => rectOf({ x, y }, { x: x + w, y: y + h });
const seg = (p: Partial<FieldSegment> = {}): FieldSegment => ({ id: "a", name: "Segmen A", color: "#fff", polygon: box(0, 0, 20_000, 10_000), orientation: "portrait", tilt: 30, azimuth: 0, gap: 20, setback: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, panels: [], visible: true, ...p });
const full = (s: FieldSegment) => ({ ...s, panels: generatePanelsForSegment(s) });

describe("modules on a slope, drawn on a map", () => {
  it("a 30 degree roof takes the rows that really fit along the slope", () => {
    // 10 m on the map is 11.55 m of roof: four rows of 2.4 m need 9.6 and five need 12.
    const old = full(seg({ polygon: box(0, 0, 20_000, 9_000) })), now = full(seg({ polygon: box(0, 0, 20_000, 9_000), slopeNorth: 0 }));
    expect([old.panels.length, now.panels.length]).toEqual([3 * 17, 4 * 17]);
    expect(now.panels[0]).toMatchObject({ w: 1134, h: 2062.9 });
  });
  it("shortens the side that runs down the slope, whichever way the row, the roof and the picture are turned", () => {
    const c = Math.cos(Math.PI / 6);
    for (const [azimuth, rotation, slopeNorth, x, y] of [[0, 0, 0, 1, c], [180, 0, 0, 1, c], [90, 0, 0, c, 1], [270, 0, 0, c, 1], [90, 90, 0, 1, c], [60, 0, 30, c, 1], [30, 30, 0, 1, c], [200, 20, 0, 1, c]]) {
      const k = planScale({ tilt: 30, azimuth, rotation, slopeNorth });
      expect(k.x).toBeCloseTo(x, 9); expect(k.y).toBeCloseTo(y, 9);
    }
    expect(planScale({ tilt: 30, azimuth: 0 })).toEqual({ x: 1, y: 1 });
    expect(planScale({ tilt: 90, azimuth: 0, slopeNorth: 0 }).y).toBeGreaterThan(0.1);
  });
  it("never overlaps, stays inside, and keeps its real size and spacing on the roof", () => {
    for (const rotation of [0, 17, 45, 90]) for (const orientation of ["portrait", "landscape"] as const) {
      const s = full(seg({ rotation, orientation, tilt: 35, azimuth: rotation + 90, slopeNorth: 0, polygon: box(0, 0, 25_000, 18_000) }));
      expect(s.panels.length).toBeGreaterThan(50);
      for (let i = 1; i < s.panels.length; i++) expect(overlap(s.panels[i - 1], s.panels[i])).toBe(false);
      const real = onRoof(s.panels, s), a = real[0], mid = (p: typeof a) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
      const near = Math.min(...real.slice(1).map((b) => Math.hypot(mid(b).x - mid(a).x, mid(b).y - mid(a).y)));
      expect([a.w, a.h].sort((p, q) => p - q).map(Math.round)).toEqual([1134, 2382]);
      expect(Math.abs(near - 1154)).toBeLessThan(1);
    }
  });
  it("area, rails and efficiency use the real module, not its shadow on the map", () => {
    const flat = full(seg()), steep = full(seg({ slopeNorth: 0 })), layout = (s: FieldSegment) => ({ settings: {}, segments: [s] }) as unknown as SavedLayout;
    expect(moduleAreaStats(layout(steep), 620).effPct!).toBeCloseTo(moduleAreaStats(layout(flat), 620).effPct!, 1);
    const d = deriveDesign(layout(steep), null);
    expect(d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / d.modules / 1e6).toBeCloseTo(1.134 * 2.382, 2);
    expect(d.panels[0].h).toBeLessThan(d.roofPanels[0].h);
  });
  it("an old segment keeps its modules until it is filled again; a new one follows its tilt", () => {
    const none = { obstacles: [], walkways: [] }, go = (a: FieldSegment, p: Partial<FieldSegment>) => follow(a, { ...a, ...p }, [], none, none, generatePanelsForSegment).segment.panels.length;
    const old = full(seg({ tilt: 10 })), now = full(seg({ tilt: 10, slopeNorth: 0 }));
    expect(go(old, { tilt: 45 })).toBe(old.panels.length);
    expect(go(now, { tilt: 45 })).toBeGreaterThan(now.panels.length);
  });
  it("the first layout still holds the size that was asked", () => {
    for (const ground of [false, true]) for (const kwp of [5, 100, 1000]) {
      const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp, ground, module: { id: "m", powerWp: 620, widthMm: 1134, heightMm: 2382 } });
      const n = (l.segments![0] as any).panels.length * 0.62;
      expect(n).toBeGreaterThanOrEqual(kwp - 1e-6); expect(n).toBeLessThan(kwp * 1.25);
    }
  });
});

describe("segments on top of each other", () => {
  const gen = generatePanelsForSegment, none = { obstacles: [], walkways: [] };
  it("a hand-made segment that is moved onto another loses the modules underneath", () => {
    const a = full(seg()), b0 = full(seg({ id: "b", polygon: box(40_000, 0, 20_000, 10_000) }));
    const b = { ...b0, panels: b0.panels.slice(3).map((p) => ({ ...p, id: p.id + 1e6 })) }, there = { ...b, polygon: box(10_000, 0, 20_000, 10_000), panels: b.panels.map((p) => ({ ...p, x: p.x - 30_000 })) };
    const now = follow(b, there, [a], none, none, gen).segment;
    expect(now.panels.length).toBeGreaterThan(0);
    expect(now.panels.some((p) => a.panels.some((q) => overlap(p, q)))).toBe(false);
  });
  it("a covered outline gets no modules", () => expect(fill(seg({ id: "b" }), [full(seg())], none, gen)).toHaveLength(0));
});

describe("which design an engine result belongs to", () => {
  const layout = (p: Partial<FieldSegment> = {}, more: object = {}) => ({ settings: { system: "Rooftop" }, site: { coordinates: { lat: -7, lng: 110 }, rotationDeg: 0 }, segments: [full(seg({ tilt: 10, ...p }))], obstacles: [], ...more }) as any;
  const run = (l: unknown, more: object = {}) => ({ design_key: designKey(l), circuit_auto: { circuit: { id: 1 } }, components: { module: { sku: "m" }, inverter: { sku: "i" } }, weather_used: { kind: "dataset", id: "1" }, ...more }) as any;
  it("is used for the same design only", () => {
    const l = layout();
    expect(engineNote(run(l), l)).toBeNull();
    expect(engineNote(run(l), JSON.parse(JSON.stringify({ ...l, updatedAt: 1, segments: [{ ...l.segments[0], name: "Lain", color: "#000" }] })))).toBeNull();
    for (const other of [layout({ tilt: 12 }), layout({ azimuth: 90 }), layout({ moduleWatts: 600 }), { ...l, segments: [{ ...l.segments[0], panels: l.segments[0].panels.slice(1) }] }, { ...l, obstacles: [{ id: 1, x: 0, y: 0, w: 1, h: 1, heightM: 3 }] },
      { ...l, electricalConfig: { inverterId: "x", inverterCount: 2 } }, { ...l, site: { coordinates: { lat: -6, lng: 110 } } }, null]) expect(engineNote(run(l), other)?.id).toBe("stale");
    expect(engineNote(run(l, { design_key: undefined }), l)?.id).toBe("stale");
  });
  it("is set aside when it ran without its module, inverter, strings or local weather", () => {
    const l = layout();
    for (const [x, why] of [[{ components: { module: null, inverter: { sku: "i" } } }, /modul/], [{ components: { module: { sku: "m" }, inverter: null } }, /inverter/], [{ circuit_auto: {} }, /string/], [{ weather_used: null }, /cuaca/]] as const) {
      const n = engineNote(run(l, x), l);
      expect(n?.id).toBe("partial"); expect(n?.body).toMatch(why);
      expect(collectWarnings({ design: deriveDesign(l, null), energy: null, energyFailed: false, losses: { values: {} } as any, shading: {} as any, engine: n }).some((w) => w.id === "partial" && w.action?.to === "calc")).toBe(true);
    }
  });
  it("is set aside when its weather is from another region, not when it is the next square", () => {
    const l = layout(), at = (latitude: number, longitude: number) => run(l, { input: { latitude: -7.763, longitude: 110.42 }, output: { weather: { latitude, longitude } } });
    expect(engineNote(at(-6.391, 108.347), l)?.body).toMatch(/cuacanya dari titik 27\d km/);
    expect(engineNote(at(-7.5, 110.625), l)).toBeNull();
    expect(engineNote(run(l, { input: { latitude: -7, longitude: 110 }, output: {} }), l)).toBeNull();
  });
  it("says what zero export took, and when a NASA run is from before the fix", () => {
    const l = layout(), r = run(l, { engine_version: "1", weather_used: { kind: "dataset", id: "1", source: "nasa_power_hourly" }, output: { annual_p50_kwh: 676648, performance_ratio_pct: 67.3, annual_curtailed_by_limiter_kwh: 210934 } });
    const notes = (x: any) => collectWarnings({ design: deriveDesign(l, null), energy: energyFromEngine(x), energyFailed: false, losses: { values: {} } as any, shading: {} as any });
    expect(notes(r).find((w) => w.id === "export")).toMatchObject({ title: expect.stringMatching(/210,9 MWh \(23,8/), body: expect.stringMatching(/887,6 MWh/) });
    expect(notes(r).some((w) => w.id === "weather-nasa")).toBe(true);
    expect(notes({ ...r, warnings: ["WEATHER_DNI_FROM_CLOSURE"] }).some((w) => w.id === "weather-nasa")).toBe(false);
    const spread = energyFromEngine(r, { weatherVariabilityPct: 5.5, systemVariabilityPct: 1 })!;
    expect(spread.sigmaPct).toBeCloseTo(5.59, 2); expect(spread.pValues[2].kwh).toBeCloseTo(676648 * (1 - 0.012816 * 5.5902), -1);
    expect(energyFromEngine(r)!.pValues[2].kwh).toBeNull();
    const clean = notes({ ...r, weather_used: { ...r.weather_used, source: "pvgis_tmy" }, output: { ...r.output, annual_curtailed_by_limiter_kwh: 0 } });
    expect(clean.some((w) => w.id === "export" || w.id === "weather-nasa")).toBe(false);
  });
});

describe("electrical numbers", () => {
  const layout = (n: number, cfg?: object) => ({ settings: {}, segments: [{ ...seg({ tilt: 10 }), panels: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: (i % 20) * 1154, y: Math.floor(i / 20) * 2402, w: 1134, h: 2382 })) }], electricalConfig: cfg }) as unknown as SavedLayout;
  it("a chosen string length alone does not choose the inverter", () => {
    const small = deriveDesign(layout(40, { manualModulesPerString: 13 }), null), big = deriveDesign(layout(900, { manualModulesPerString: 13 }), null);
    expect(small.inverterChosen).toBe(false);
    expect(small.solution!.stringGroups[0].modulesPerString).toBe(13);
    expect(big.solution!.acNameplateKw).toBeGreaterThan(small.solution!.acNameplateKw * 5);
    expect(deriveDesign(layout(900, { inverterId: "", inverterCount: 0 }), null).solution!.acNameplateKw).toBe(deriveDesign(layout(900), null).solution!.acNameplateKw);
  });
  it("says when the AC voltage drop is measured from a proposed place", () => {
    const open = deriveDesign(layout(200), null).solution!, set = deriveDesign(layout(200, { mdpPin: { id: "mdp-main", label: "MDP", x: 0, y: 0 } }), null).solution!;
    expect(open.placed).toBe(false); expect(open.acVoltageDropPct).toBeGreaterThan(0); expect(set.acVoltageDropPct).toBeGreaterThan(0);
    expect(open.validations.find((v) => v.id === "vdrop")).toMatchObject({ status: "pass", detail: expect.stringMatching(/posisi otomatis/) });
    expect(deriveDesign(layout(200, { mdpPin: { id: "m", label: "MDP", x: 0, y: 0 }, inverterPins: open.inverterPins.map((p) => ({ ...p, userDragged: true })) }), null).solution!.validations.find((v) => v.id === "vdrop")!.detail).not.toMatch(/otomatis/);
  });
  it("the MPPT table adds up to the modules on the roof", () => {
    for (const n of [7, 15, 31, 200, 333]) {
      const d = deriveDesign(layout(n), null), rows = inverterRows(d);
      if (!rows.length) continue;
      const sum = rows.reduce((a, r: any) => a + r.mppt.reduce((b: number, m: any) => b + m.modules, 0) * (r.count ?? 1), 0);
      expect({ n, sum: Math.min(sum, n) }).toEqual({ n, sum });
      expect(rows.every((r: any) => r.mppt.every((m: any) => m.modules >= 0))).toBe(true);
    }
  });
  it("names each electrical failure in the proposal check", () => {
    const d = deriveDesign(layout(200), null);
    const gaps = deckGaps({ design: d, energy: null, report: reportMeta(null), value: null, facts: { electrical: [["", ""]] }, deck: {}, sitePicture: true, unsafe: [{ label: "Tegangan string", detail: "1.200 V melewati 1.100 V." }] } as any);
    expect(gaps.find((g) => g.id === "unsafe-0")).toMatchObject({ to: "string", text: expect.stringMatching(/1\.200 V/) });
  });
});

describe("typed numbers", () => {
  it("reads rupiah the way people write them", () => {
    for (const [t, v] of [["9.500.000", 9.5e6], ["Rp 9.500.000", 9.5e6], ["9,5 jt", 9.5e6], ["9.5jt", 9.5e6], ["9,5 juta", 9.5e6], ["750 rb", 750e3], ["1,2 miliar", 1.2e9], ["9.500", 9500], ["9500000", 9.5e6], ["1.234.567,5", 1234567.5]] as const) expect(readNumber(t, 0, true)).toBeCloseTo(v, 6);
  });
  it("keeps decimals where they belong and refuses the rest", () => {
    expect(readNumber("9,5")).toBe(9.5); expect(readNumber("12.125", 2, false, 100)).toBe(12.125); expect(readNumber("1.100", 1)).toBe(1100); expect(readNumber("0.750", 2)).toBe(0.75); expect(readNumber("110.420", 4)).toBe(110.42); expect(readNumber("1.500", 0)).toBe(1500); expect(readNumber("-7,25", 2)).toBe(-7.25);
    for (const t of ["", "abc", "9,5 jt", "1,2,3", "--4", "1.2.3"]) expect(readNumber(t)).toBeNaN();
  });
});
