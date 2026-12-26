import { describe, expect, it } from "vitest";
import { designKey } from "../../engine/designKey";
import { layoutToScene } from "../../engine/sceneAdapter";
import { heightAt, lieOf, roofPlanes, slopeGap, unknownSlopes } from "../../pv/roofPlanes";
import { wingOf, wingRise } from "../../pv/wing";
import { moduleShade, NO_SLOPE, shadeSources, sunAt } from "../shading";
import { buildingShade, moduleLoss, parapetsOf, slopeShade } from "./shade";

const TAN = Math.tan((30 * Math.PI) / 180);
const seg = (id: string, x0: number, x1: number, azimuth: number, extra: object = {}) => ({ id, polygon: [{ x: x0, y: 0 }, { x: x1, y: 0 }, { x: x1, y: 20000 }, { x: x0, y: 20000 }], tilt: 30, azimuth, slopeNorth: 0, visible: true, ...extra });
/** A gable with its ridge north to south at x = 10 m: the west side faces west, the east side east. */
const metal = { survey: { roofType: "Metal, standing seam" } };
const gable: any = { settings: metal, segments: [seg("west", 0, 10000, 270), seg("east", 10000, 20000, 90)] };
const planes = roofPlanes(gable, false);
const dark = (bearing: number, elevation: number, x: number) => slopeShade(planes)!((bearing * Math.PI) / 180, Math.tan((elevation * Math.PI) / 180))!(x, 10000);

describe("height of a sloping roof", () => {
  it("rises from both eaves to one ridge", () => {
    expect(heightAt(planes, 1, 10000)).toBeCloseTo(0, 2);
    expect(heightAt(planes, 9999, 10000)).toBeCloseTo(10 * TAN, 2);
    expect(heightAt(planes, 10001, 10000)).toBeCloseTo(10 * TAN, 2);
    expect(heightAt(planes, 5000, 10000)).toBeCloseTo(5 * TAN, 6);
  });
  it.each([0, 90, 180, 270])("faces downhill towards %i degrees", (azimuth) => {
    // The point near the edge the segment faces is low, its opposite high.
    const p = roofPlanes({ settings: metal, segments: [seg("a", 0, 20000, azimuth)] } as any, false), a = (azimuth * Math.PI) / 180, mid = { x: 10000, y: 10000 };
    const low = heightAt(p, mid.x + 9000 * Math.sin(a), mid.y - 9000 * Math.cos(a)), high = heightAt(p, mid.x - 9000 * Math.sin(a), mid.y + 9000 * Math.cos(a));
    expect(high - low).toBeCloseTo(18 * TAN, 4);
  });
  it("turns with the drawing", () => {
    // North is 90 degrees to the right on the page: a roof facing north falls towards the right.
    const p = roofPlanes({ settings: metal, site: { rotationDeg: 90 }, segments: [seg("a", 0, 20000, 0, { slopeNorth: 90 })] } as any, false);
    expect(heightAt(p, 1000, 10000)).toBeGreaterThan(heightAt(p, 19000, 10000));
  });
  it("continues one slope split in two parts", () => {
    const p = roofPlanes({ settings: metal, segments: [seg("low", 0, 10000, 270), seg("up", 11000, 20000, 270)] } as any, false);
    expect(heightAt(p, 11000, 10000)).toBeCloseTo(11 * TAN, 2);
  });
  it("has no plane for a level roof, a rack with a row pitch or a ground table", () => {
    const roof = (kind: string, extra: object = {}) => ({ settings: { survey: { roofType: kind } }, segments: [seg("a", 0, 10000, 0, extra)] }) as any;
    // A flat deck with tilted modules and no row pitch: the drawing alone would look like a slope.
    expect([lieOf(seg("a", 0, 1, 0), roof("Dak beton")), lieOf(seg("a", 0, 1, 0, { rowSpacing: 800 }), roof("Dak beton")), lieOf(seg("a", 0, 1, 0, { rowSpacing: 800 }), roof("")), lieOf(seg("a", 0, 1, 0, { tilt: 0 }), roof(""))]).toEqual(["level", "level", "unknown", "level"]);
    expect([roofPlanes(roof("Dak beton"), false), unknownSlopes(roof("Dak beton"), false), roofPlanes(gable, true)]).toEqual([[], [], []]);
    expect(lieOf(seg("a", 0, 1, 0), { settings: { conditions: { rackingType: "flush" } } } as any)).toBe("slope");
  });
  it("is unknown, not guessed, while nobody has said what the roof is", () => {
    const bare: any = { segments: gable.segments, obstacles: [{ x: 1000, y: 1000, w: 500, h: 500, heightM: 1 }] };
    expect([roofPlanes(bare, false), unknownSlopes(bare, false), slopeGap(bare, false)]).toEqual([[], ["west", "east"], true]);
    expect(shadeSources(bare, false)).toEqual({ missing: [NO_SLOPE], obstacles: [] });
  });
  it("is the height 3D draws", () => {
    const w = wingOf(gable.segments[0], { x: 0, y: 0 }, 0, null, planes[0]);
    expect(wingRise(w, 5, 10)).toBeCloseTo(heightAt(planes, 5000, 10000), 6);
  });
});

describe("one side of a gable shading the other", () => {
  it("shades the west side while the morning sun is lower than the roof pitch", () => {
    expect([dark(90, 20, 5000), dark(90, 29, 500), dark(90, 31, 5000), dark(90, 60, 9000)]).toEqual([true, true, false, false]);
    expect(dark(90, 20, 15000)).toBe(false);
  });
  it("mirrors in the afternoon", () => expect([dark(270, 20, 15000), dark(270, 20, 5000), dark(270, 40, 15000)]).toEqual([true, false, false]));
  it("does nothing when the sun runs along the ridge", () => expect([dark(0, 10, 5000), dark(180, 10, 15000)]).toEqual([false, false]));
  it.each([-7, 7, -45, 45])("takes a west-facing module's morning light at latitude %i", (lat) => {
    const module = [{ x: 4000, y: 9000, w: 1000, h: 2000 }], east = [{ x: 15000, y: 9000, w: 1000, h: 2000 }];
    const west = moduleLoss(gable, false, module, [], lat, 0)[0];
    expect(west).toBeGreaterThan(0);
    // Same place mirrored loses the same in the afternoon.
    expect(moduleLoss(gable, false, east, [], lat, 0)[0]).toBeCloseTo(west, 2);
    expect(sunAt(lat, 80, 8).azimuth).toBeGreaterThan(0);
    expect(sunAt(lat, 80, 8).azimuth).toBeLessThan(180);
  });
});

describe("things on a slope", () => {
  const obstacle = { x: 4000, y: 9000, w: 1000, h: 1000, heightM: 1 };
  const panel = (x: number) => [{ x, y: 9000, w: 1000, h: 1000 }];
  const lossOn = (l: any, x: number) => moduleShade(panel(x), shadeSources(l, false).obstacles, -7, 0, buildingShade(parapetsOf(l), [], []), (a, b) => heightAt(roofPlanes(l, false), a, b))[0];
  const one: any = { settings: metal, segments: [seg("a", 0, 10000, 270)], obstacles: [obstacle] };
  const flat: any = { settings: { survey: { roofType: "Dak beton" } }, segments: [seg("a", 0, 10000, 270, { slopeNorth: undefined })], obstacles: [obstacle] };
  it("stands on the roof: less shade uphill of it, more downhill", () => {
    expect(lossOn(one, 5600)).toBeLessThan(lossOn(flat, 5600));
    expect(lossOn(one, 2400)).toBeGreaterThan(lossOn(flat, 2400));
  });
  it("leaves a flat roof exactly as before", () => {
    const old = moduleShade(panel(5600), [obstacle], -7, 0);
    expect(lossOn(flat, 5600)).toBe(old[0]);
    expect(shadeSources(flat, false).obstacles).toEqual([obstacle]);
    expect(parapetsOf({ settings: { survey: { roofType: "Dak beton" } }, segments: [seg("a", 0, 10000, 270, { slopeNorth: undefined, parapets: [1000] })] } as any)[0]).not.toHaveProperty("za");
  });
  it("measures 3,000 modules on a gable in seconds", () => {
    const panels = Array.from({ length: 3000 }, (_, i) => ({ x: (i % 50) * 390, y: Math.floor(i / 50) * 320, w: 350, h: 300 }));
    const t = performance.now();
    moduleLoss({ ...gable, obstacles: [obstacle] }, false, panels, shadeSources({ ...gable, obstacles: [obstacle] } as any, false).obstacles, -7, 0);
    console.log(`3000 modules on a gable: ${Math.round(performance.now() - t)} ms`);
  });
});

describe("results computed before the roof was what it is now", () => {
  const panels = [{ id: 1, x: 2000, y: 2000, w: 1000, h: 2000 }];
  const layout = (kind: string, tilt = 30): any => ({ settings: { survey: { roofType: kind } }, segments: [seg("a", 0, 10000, 270, { tilt, panels, moduleWatts: 580 })] });
  it("lapse when a plane, its direction or what is known about it changes", () => {
    const sloped = designKey(layout("Genteng"));
    expect(new Set([sloped, designKey(layout("Genteng", 20)), designKey(layout("Dak beton")), designKey(layout(""))]).size).toBe(4);
    expect(designKey({ ...layout("Genteng"), segments: [{ ...layout("Genteng").segments[0], polygon: gable.segments[1].polygon }] })).not.toBe(sloped);
  });
  it("keep the key of a flat roof as it was", () => {
    const { settings: _s, ...bare } = layout("Dak beton");
    expect(designKey(layout("Dak beton"))).toBe(designKey({ ...bare, settings: { roofZones: { slopeDeg: { a: 0 } } } }));
  });
  it("send the engine the module at its height on the slope", () => {
    const z = (kind: string) => layoutToScene(layout(kind)).scene.modules[0].center_enu[2];
    expect(z("Genteng")).toBeCloseTo(2.5 * TAN, 6);
    expect(z("Dak beton")).toBe(0);
  });
});
