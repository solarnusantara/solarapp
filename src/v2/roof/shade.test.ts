import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { buildSimRequest, deriveDesign } from "../design";
import { shadingOf } from "../shading";
import { canShade, moduleLoss, parapetsOf, rackTables, rowShade } from "./shade";
import { parapetEnds } from "../cad/mountingSheets";
import { buildingOf } from "./building";

const rack = (over: object = {}): any => {
  const s: any = { id: "a", name: "A", polygon: [{ x: 0, y: 0 }, { x: 12000, y: 0 }, { x: 12000, y: 9000 }, { x: 0, y: 9000 }], orientation: "landscape", tilt: 35, azimuth: 0, gap: 20, setback: 300, rowSpacing: 100, tableRows: 1, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, ...over };
  return { ...s, panels: generatePanelsForSegment(s).map((p, i) => ({ ...p, id: i + 1 })) };
};
const lay = (seg: any): any => ({ segments: [seg], site: { coordinates: { lat: -6.2, lng: 106.8 } } });
const loss = (l: any, ground = false) => moduleLoss(l, ground, l.segments[0].panels, [], -6.2, 0);
/** Northern front: the panels face north, so the row with the smallest y is in front. */
const byRow = (l: any, v: Float64Array) => { const rows = new Map<number, number>(); l.segments[0].panels.forEach((p: any, i: number) => rows.set(p.y, Math.max(rows.get(p.y) ?? 0, v[i]))); return [...rows].sort(([a], [b]) => a - b).map(([, x]) => x); };

describe("rows shading each other", () => {
  it("shades the rows behind and never the front one when two tilted rows stand close", () => {
    const l = lay(rack()), rows = byRow(l, loss(l));
    expect(rows.length).toBeGreaterThan(2);
    expect(rows[0]).toBe(0);
    for (const x of rows.slice(1)) expect(x).toBeGreaterThan(0.005);
  });
  it("shades less when the rows stand further apart", () => {
    const near = lay(rack()), far = lay(rack({ rowSpacing: 1500 }));
    expect(Math.max(...loss(far))).toBeLessThan(Math.max(...loss(near)));
  });
  it("works on a turned roof", () => {
    const flat = rack(), turn = (p: any) => ({ x: -p.y, y: p.x });
    const turned = { ...flat, azimuth: 90, panels: flat.panels.map((p: any) => { const c = turn({ x: p.x + p.w / 2, y: p.y + p.h / 2 }); return { ...p, x: c.x - p.w / 2, y: c.y - p.h / 2, rot: 90 }; }) };
    expect(Math.max(...loss(lay(turned)))).toBeGreaterThan(0.005);
  });
  it("leaves flush modules on a pitched roof alone, and counts ground tables", () => {
    const flush = lay(rack({ rowSpacing: undefined, slopeNorth: 0 }));
    expect(rowShade(rackTables(flush, false))).toBeUndefined();
    expect(canShade(flush, false, [])).toBe(false);
    expect(canShade(lay(rack()), true, [])).toBe(true);
    expect(canShade({ segments: [] } as any, false, [])).toBe(false);
  });
  it("stays quick for a few thousand modules", () => {
    const big = lay(rack({ polygon: [{ x: 0, y: 0 }, { x: 120000, y: 0 }, { x: 120000, y: 90000 }, { x: 0, y: 90000 }] }));
    expect(big.segments[0].panels.length).toBeGreaterThan(2500);
    const t0 = performance.now();
    loss(big);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe("parapets", () => {
  const wall = (mm: number) => lay(rack({ tilt: 0, rowSpacing: undefined, parapets: [mm, null, null, null] }));
  it("gives the modules next to a 1 m parapet a shade value and enters the energy shading", () => {
    const l = wall(1000), v = byRow(l, loss(l));
    expect(v[0]).toBeGreaterThan(0.02);
    expect(v[v.length - 1]).toBeLessThan(v[0]);
    const s = shadingOf(l, deriveDesign(l, null));
    expect(s.state === "ok" && s.planes[0].diffuse).toBeGreaterThan(0);
  });
  it("counts from the module plane once the gap under the modules is known, and old projects have none", () => {
    expect(parapetsOf({ ...wall(1000), settings: { siteData: { standOffMm: 100 } } })[0].heightM).toBeCloseTo(0.9);
    expect(parapetsOf(lay(rack()))).toEqual([]);
  });
});

describe("building heights on the roof section", () => {
  it("puts each parapet on the end of the slope it stands on, and survives a changed outline", () => {
    const seg = rack({ parapets: [800, null, 500, null] });
    expect(parapetEnds(seg, { x: 0, y: 1 })).toEqual({ eave: 800, ridge: 500 });
    expect(parapetsOf(lay({ ...seg, parapets: [800, null] }))).toHaveLength(4);
    expect(buildingOf({ settings: { survey: { heightM: 4 } } } as any).eaveM).toBe(4);
    expect(buildingOf(null)).toEqual({ eaveM: undefined, ridgeM: undefined, gutterM: undefined });
  });
});

describe("row shade in energy", () => {
  // The hourly simulator gets planes with a tilt and a bearing and no positions (backend/src/sim.rs), so it cannot shade one row by another itself.
  it("enters the request once, in place of the assumed percentage", () => {
    const l = lay(rack()), d = deriveDesign(l, null), s = shadingOf(l, d);
    expect(s.state).toBe("ok");
    const req = buildSimRequest(d, {} as any, s.state === "ok" ? s.planes : null)!;
    expect(req.shadingPct).toBe(0);
    expect(req.planes![0].diffuseShade!).toBeGreaterThan(0);
    expect(Math.max(...req.planes![0].beamShade!.flat())).toBeGreaterThan(0);
  });
  it("leaves flush roofs as they were", () => {
    const l = lay(rack({ rowSpacing: undefined, slopeNorth: 0 }));
    expect(shadingOf(l, deriveDesign(l, null)).state).toBe("none");
  });
});
