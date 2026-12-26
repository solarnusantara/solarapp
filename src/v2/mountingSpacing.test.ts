import { describe, expect, it } from "vitest";
import { longestSpan, mountingInputs, railLabel, railLayout, railRuns, takeoff, type Box } from "./mounting";

const grid = (cols: number, rows: number): Array<Box & { id: number }> => Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: 500 + (i % cols) * 1154, y: 500 + Math.floor(i / cols) * 2402, w: 1134, h: 2382 }));
/** Roof falling to the right, so the rails run across purlins that lie up and down. */
const roof = (settings: any = {}, cols = 8, rows = 2) => {
  const panels = grid(cols, rows), W = cols * 1154 + 980, H = rows * 2402 + 980;
  const layout: any = { settings: { system: "Rooftop", ...settings }, segments: [{ id: "a", visible: true, tilt: 10, azimuth: 90, polygon: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], panels }] };
  return { layout, panels };
};
const run = (r: ReturnType<typeof roof>) => takeoff(railRuns(r.panels), mountingInputs(r.layout));
const purlins = { purlinDir: "Melintang lereng", purlinPitchMm: 1500, purlinFirstMm: 200 };

describe("zone spacing with purlins", () => {
  const zoned = roof({ siteData: purlins, mounting: { supportSpacingM: 1.6 }, roofZones: { edgeM: 1.5, edgeSpacingM: 1, cornerSpacingM: 0.7 } });
  const t = run(zoned);
  it("says which zone spacing the purlins cannot give, and on which rails", () => {
    const issue = t.issues.find((x) => x.code === "spacing")!;
    expect(issue.level).toBe("fail");
    expect(issue.rails!.length).toBeGreaterThan(0);
    expect(issue.text).toContain(`A-${issue.rails![0].name}`);
    expect(t.spans.corner.drawn).toBeGreaterThan(t.spans.corner.asked);
    expect(longestSpan(t)).toBeCloseTo(1500, 0);
  });
  it("is met where the purlins are close enough", () => {
    const near = run(roof({ siteData: { ...purlins, purlinPitchMm: 600 }, mounting: { supportSpacingM: 1.6 }, roofZones: { edgeM: 1.5, edgeSpacingM: 1.2, cornerSpacingM: 0.7 } }));
    expect(near.issues.filter((x) => x.code === "spacing")).toEqual([]);
    expect(near.spans.corner.drawn).toBeLessThanOrEqual(700.01);
  });
  it("takes the purlins of this roof over those of the site", () => {
    const own = run(roof({ siteData: purlins, mounting: { supportSpacingM: 1.6 }, purlins: { a: { pitchMm: 1000 } } }));
    expect(longestSpan(own)).toBeLessThanOrEqual(1000.01);
    expect(own.supports).toBeGreaterThan(run(roof({ siteData: purlins, mounting: { supportSpacingM: 1.6 } })).supports!);
  });
});

describe("rail names", () => {
  it("numbers every rail of a roof once", () => {
    const r = roof({ mounting: { supportSpacingM: 1.2 } }), { rails } = railLayout(railRuns(r.panels), mountingInputs(r.layout));
    expect(new Set(rails.map(railLabel)).size).toBe(rails.length);
    expect(rails.map(railLabel)).toContain("A-R1");
  });
});

describe("a rail end that just misses its purlin", () => {
  // Rails start at x = 500; a purlin 5 mm before that is outside the rail.
  const settings = { siteData: { ...purlins, purlinFirstMm: 495, cantileverPct: 40, endOverhangMm: 0 }, mounting: { supportSpacingM: 1.6 } };
  const before = run(roof(settings));
  it("offers to lengthen it by what is missing, and then the support is there", () => {
    const issue = before.issues.find((x) => x.code === "cantilever")!;
    expect(issue.fix).toMatchObject({ reachMm: 5 });
    const after = run(roof({ ...settings, mounting: { supportSpacingM: 1.6, reachMm: 5 } }));
    expect(after.issues.filter((x) => x.code === "cantilever")).toEqual([]);
    expect(after.railM).toBeCloseTo(before.railM + (issue.fix!.rails * 5) / 1000, 6);
  });
  it("offers nothing when the purlin is far off", () => {
    const far = run(roof({ siteData: { ...settings.siteData, purlinFirstMm: 100 }, mounting: { supportSpacingM: 1.6 } }));
    expect(far.issues.find((x) => x.code === "cantilever")?.fix).toBeUndefined();
  });
});
