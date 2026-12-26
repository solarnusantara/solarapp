import { describe, expect, it } from "vitest";
import { DEFAULT_MOUNTING, mountingInputs, railLayout, purlinLines, railRuns, takeoff, type Box, type MountingInputs } from "./mounting";

const grid = (cols: number, rows: number, w = 1134, h = 2382, gap = 20): Array<Box & { id: number }> =>
  Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: (i % cols) * (w + gap), y: Math.floor(i / cols) * (h + gap), w, h }));
const rules = (p: Partial<MountingInputs> = {}): MountingInputs => ({ ...DEFAULT_MOUNTING, ...p });
/** One row of modules 10 m long. */
const tenM = () => railRuns(Array.from({ length: 10 }, (_, i) => ({ x: i * 1000, y: 0, w: 1000, h: 2000 })));

/** A roof drawn as a rectangle around one row, with the site and zone data given. */
const roof = (site: any, extra: any = {}, seg: any = {}, cols = 8, rows = 1) => {
  const panels = grid(cols, rows).map((p) => ({ ...p, x: p.x + 500, y: p.y + 500 })), W = cols * 1154 + 980, H = rows * 2402 + 980;
  const layout: any = { settings: { system: "Rooftop", siteData: site, ...extra }, segments: [{ id: "a", visible: true, tilt: 10, azimuth: 0, slopeNorth: undefined, polygon: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], panels, ...seg }] };
  return { layout, panels, H, W };
};

describe("rail ends and length", () => {
  it("adds the overhang past both end clamps to every rail, and the bars follow", () => {
    const t = takeoff(tenM(), rules({ endOverhangMm: 50, wastePct: 0 }));
    expect(t.railM).toBeCloseTo(2 * 10.1, 6);
    expect(t).toMatchObject({ bars: 5, splices: 4 });
    expect(takeoff(tenM(), rules({ wastePct: 0 })).railM).toBeCloseTo(20, 6);
  });
  it("sets the first support no further in than the cantilever limit", () => {
    const [r] = railLayout(tenM(), rules({ supportSpacingM: 1.2, cantileverPct: 33 })).rails;
    expect(r.supports![0]).toBeCloseTo(396, 3);
    expect(10000 - r.supports!.at(-1)!).toBeCloseTo(396, 3);
    for (let i = 1; i < r.supports!.length; i++) expect(r.supports![i] - r.supports![i - 1]).toBeLessThanOrEqual(1200.001);
  });
  it("staggers the second rail between the supports of the first", () => {
    const [a, b] = railLayout(tenM(), rules({ supportSpacingM: 1.25, stagger: true })).rails;
    expect(b.supports![1]).toBeCloseTo((a.supports![0] + a.supports![1]) / 2, 3);
    expect(b.supports!.length).toBe(a.supports!.length + 1);
  });
});

describe("expansion breaks and splices", () => {
  const forty = () => railRuns(Array.from({ length: 34 }, (_, i) => ({ x: i * 1180, y: 0, w: 1160, h: 2000 })));
  it("cuts a 40 m row with a 15 m limit into three pieces, between modules, with more end clamps and jumpers", () => {
    const free = takeoff(forty(), rules()), cut = takeoff(forty(), rules({ maxRailM: 15, endOverhangMm: 5 }));
    expect(cut.breaks).toBe(4);
    expect(cut.endClamps).toBe(free.endClamps + 8);
    expect(cut.midClamps).toBe(free.midClamps - 4);
    const rails = railLayout(forty(), rules({ maxRailM: 15 })).rails;
    expect(rails).toHaveLength(6);
    for (const r of rails) { expect(r.s1 - r.s0).toBeLessThanOrEqual(15000); for (const m of r.mids) expect(m % 1180).toBeCloseTo(1170, 3); }
    // No module straddles a break: every break is in a joint.
    for (const r of rails.filter((r) => r.s0 > 0)) expect((r.s0 % 1180)).toBeGreaterThanOrEqual(1160);
  });
  it("says so when the joint at a break is too narrow for two end clamps", () => {
    expect(takeoff(forty(), rules({ maxRailM: 15, endOverhangMm: 50 })).issues.map((x) => x.code)).toContain("break-gap");
  });
  it("moves a splice away from a support", () => {
    const i = rules({ supportSpacingM: 1.4, spliceClearMm: 150, railStockM: 4.2 });
    for (const r of railLayout(tenM(), i).rails) for (const c of r.splices) for (const s of r.supports!) expect(Math.abs(s - c)).toBeGreaterThanOrEqual(149.9);
    const moved = railLayout(railRuns(Array.from({ length: 6 }, (_, i) => ({ x: i * 1400, y: 0, w: 1400, h: 2000 }))), rules({ supportSpacingM: 2.1, spliceClearMm: 200 })).rails[0];
    expect(moved.splices[0]).toBeCloseTo(4000, 3);
  });
});

describe("clamp zone of the module manual", () => {
  const row = () => railRuns([{ x: 0, y: 0, w: 1134, h: 2278 }]);
  it("fails rails at a quarter of a 2278 mm module when the manual allows 300 to 400 mm", () => {
    const t = takeoff(row(), rules({ clampMinMm: 300, clampMaxMm: 400 }));
    expect(t.issues).toMatchObject([{ code: "clamp", level: "fail" }]);
    expect(t.issues[0].text).toContain("570 mm");
  });
  it("passes once the rails are moved", () => {
    expect(takeoff(row(), rules({ clampMinMm: 300, clampMaxMm: 400, railOffsetMm: 350 })).issues).toEqual([]);
    expect(railLayout(row(), rules({ railOffsetMm: 350 })).rails.map((r) => r.at)).toEqual([350, 1928]);
  });
});

describe("purlins", () => {
  // Portrait modules, roof falling to the bottom of the plan: rails run across, purlins across too.
  const site = { purlinDir: "Melintang lereng", purlinPitchMm: 1500, purlinFirstMm: 200 };
  it("puts every support on a purlin line when the rails cross them", () => {
    // Landscape modules on a roof falling to the right: rails run up the slope.
    const { layout, panels } = roof({ purlinDir: "Melintang lereng", purlinPitchMm: 1500, purlinFirstMm: 200 }, { mounting: { supportSpacingM: 1.6 } }, { azimuth: 90 }, 8, 1);
    const i = mountingInputs(layout), { rails, issues } = railLayout(railRuns(panels), i), lines = i.roofs!.get(1)!.purlins!;
    expect(lines.axis).toBe("x");
    for (const r of rails) for (const s of r.supports!) expect(lines.at.some((p) => Math.abs(p - s) < 0.01)).toBe(true);
    expect(issues.filter((x) => x.code === "purlin-pitch")).toEqual([]);
  });
  it("draws them across the roof, one line each, cut to its edge", () => {
    const { layout } = roof(site, {}, { azimuth: 180 }), frame = mountingInputs(layout).roofs!.get(1)!, lines = purlinLines(frame);
    expect(lines).toHaveLength(frame.purlins!.at.length);
    const xs = frame.plan.map((q) => q.x);
    for (const [a, b] of lines) { expect(a.y).toBeCloseTo(b.y, 3); expect(Math.abs(b.x - a.x)).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 0); }
  });
  it("warns when the purlins are further apart than the supports may be", () => {
    const { layout, panels } = roof(site, { mounting: { supportSpacingM: 1.2 } }, { azimuth: 90 }, 8, 1);
    expect(takeoff(railRuns(panels), mountingInputs(layout)).issues.map((x) => x.code)).toContain("purlin-pitch");
  });
  it("measures the first purlin from the lower edge of the roof", () => {
    const { layout, H } = roof(site, {}, { azimuth: 180 });
    expect(mountingInputs(layout).roofs!.get(1)!.purlins).toEqual({ axis: "y", at: [H - 3200, H - 1700, H - 200].map((v) => expect.closeTo(v, 1)) });
  });
  it("moves a rail that lies along the purlins onto one inside the clamp zone, or says it cannot", () => {
    const at = (min: number, max: number) => { const { layout, panels } = roof({ ...site, purlinPitchMm: 1200, clampMinMm: min, clampMaxMm: max }, {}, { azimuth: 180 }); return { i: mountingInputs(layout), panels }; };
    const wide = at(100, 1100), { rails } = railLayout(railRuns(wide.panels), wide.i), lines = wide.i.roofs!.get(1)!.purlins!.at;
    for (const r of rails) expect(lines.some((p) => Math.abs(p - r.at) < 0.01)).toBe(true);
    const narrow = at(400, 450);
    expect(takeoff(railRuns(narrow.panels), narrow.i).issues.map((x) => x.code)).toContain("purlin-off");
  });
  it("keeps the old numbers on a project without the new data", () => {
    const { layout, panels } = roof({}, { mounting: { supportSpacingM: 1.2 } });
    expect(takeoff(railRuns(panels), mountingInputs(layout))).toEqual(takeoff(railRuns(panels), rules({ supportSpacingM: 1.2 })));
  });
  it("works on a turned roof", () => {
    const { layout, panels } = roof(site, { mounting: { supportSpacingM: 1.6 } }, { azimuth: 90 });
    const turn = (p: any) => { const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6), x = p.x + (p.w ?? 0) / 2, y = p.y + (p.h ?? 0) / 2; return { x: x * c - y * s - (p.w ?? 0) / 2, y: x * s + y * c - (p.h ?? 0) / 2 }; };
    const seg = layout.segments[0], turned = seg.panels.map((p: any) => ({ ...p, ...turn(p), rot: 30 }));
    const t2: any = { ...layout, segments: [{ ...seg, azimuth: 120, polygon: seg.polygon.map(turn), panels: turned }] };
    const a = takeoff(railRuns(panels), mountingInputs(layout)), b = takeoff(railRuns(turned), mountingInputs(t2));
    expect(b).toMatchObject({ rails: a.rails, supports: a.supports });
  });
});

describe("wind zones", () => {
  const build = (edge?: number, corner?: number) => {
    const { layout, panels } = roof({}, { mounting: { supportSpacingM: 1.2 }, roofZones: { edgeM: 2, edgeSpacingM: edge, cornerSpacingM: corner } }, {}, 12, 4);
    return takeoff(railRuns(panels), mountingInputs(layout));
  };
  it("counts clamps, supports and modules per zone", () => {
    const t = build();
    expect(t.zones!.interior.modules + t.zones!.edge.modules + t.zones!.corner.modules).toBe(48);
    expect(t.zones!.corner.modules).toBeGreaterThan(0);
    expect(t.zones!.interior.supports + t.zones!.edge.supports + t.zones!.corner.supports).toBe(t.supports);
    expect(t.zones!.interior.clamps + t.zones!.edge.clamps + t.zones!.corner.clamps).toBe(t.midClamps + t.endClamps);
  });
  it("adds supports where the zone asks for a shorter spacing", () => expect(build(1.0, 0.8).supports!).toBeGreaterThan(build().supports!));
});

describe("a few thousand modules", () => {
  it("lays all rails quickly", () => {
    const { layout, panels } = roof({ purlinDir: "Melintang lereng", purlinPitchMm: 1400, purlinFirstMm: 100, endOverhangMm: 50, spliceClearMm: 100 }, { mounting: { supportSpacingM: 1.5 }, roofZones: { edgeM: 2 } }, { azimuth: 90 }, 60, 60);
    const t = performance.now();
    expect(takeoff(railRuns(panels), mountingInputs(layout)).modules).toBe(3600);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
