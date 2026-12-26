import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { applyOps, diff } from "../../collab/ops";
import { designLines } from "../boq";
import { drawingSet } from "../cad/set";
import { deriveDesign, buildSimRequest } from "../design";
import { planOf, layoutDxf } from "../drawings";
import { offModules, offOf, omitModules, restoreModules } from "./omit";

const base: any = { id: "seg-a", name: "A", polygon: [{ x: 0, y: 0 }, { x: 16000, y: 0 }, { x: 16000, y: 8000 }, { x: 0, y: 8000 }], orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true };
const seg = { ...base, panels: generatePanelsForSegment(base).map((p, i) => ({ ...p, id: i + 1 })) };
const n = seg.panels.length;
const [cut] = omitModules([seg], new Set([1, 2]));
const layout: any = { segments: [cut], site: { coordinates: { lat: -6, lng: 107 } } };
const strip = (s: any): number[][] => s.panels.map((p: any) => [p.x, p.y]);

describe("switched-off modules", () => {
  it("leave every count: capacity, strings, energy request and bill of quantities", () => {
    const d = deriveDesign(layout, null);
    expect(d.modules).toBe(n - 2);
    expect(d.dcKwp).toBeCloseTo(((n - 2) * 580) / 1000);
    expect([...d.solution!.panelClusterMap.keys()]).not.toContain(1);
    expect(d.solution!.stringGroups.reduce((a, g) => a + g.totalModules, 0)).toBe(n - 2);
    expect(buildSimRequest(d, {} as any)!.capacityKwp).toBeCloseTo(((n - 2) * 580) / 1000);
    expect(designLines(d, layout).find((l) => l.id === "sync-pv")!.quantity).toBe(n - 2);
  });
  it("stay drawn, hatched, on the plan, the sheet and the DXF", () => {
    const d = deriveDesign(layout, null);
    expect(planOf(d, layout)!.off).toHaveLength(2);
    const pv = drawingSet({ design: d, layout, project: null })!.sheets.find((s) => s.no === "PV-001")!;
    expect(pv.ents.some((e) => e.l === "MODUL_MATI")).toBe(true);
    expect(layoutDxf({ modules: cut.panels, off: offModules([cut]), areas: [], site: null, obstacles: [], walkways: [] })).toContain("MODUL_MATI");
  });
  it("are not put back by filling the roof again, and come back when asked", () => {
    expect(generatePanelsForSegment(cut)).toHaveLength(n - 2);
    const [back] = restoreModules([cut]);
    expect(back.panels).toHaveLength(n);
    expect(offOf(back)).toEqual([]);
    expect(new Set(back.panels.map((p: any) => p.id)).size).toBe(n);
  });
  it("travel with a segment that is moved or turned, also on a turned roof", () => {
    const moved = { ...cut, panels: cut.panels.map((p: any) => ({ ...p, x: p.x + 1000, y: p.y + 500 })), polygon: cut.polygon.map((p: any) => ({ x: p.x + 1000, y: p.y + 500 })) };
    expect(offOf(moved)[0].x).toBeCloseTo(offOf(cut)[0].x + 1000);
    const turned = { ...cut, panels: [], polygon: cut.polygon.map((p: any) => ({ x: -p.y, y: p.x })) }, a = offOf(cut)[0], b = offOf(turned)[0];
    expect(b.x + b.w / 2).toBeCloseTo(-(a.y + a.h / 2));
    expect(b.rot).toBeCloseTo(90);
  });
  it("count again once a module is put on their place", () => expect(offOf({ ...cut, panels: seg.panels })).toEqual([]));
  it("reach other people and old projects stay as they are", () => {
    expect(strip(applyOps({ segments: [seg] }, diff({ segments: [seg] }, { segments: [cut] })).segments[0])).toEqual(strip(cut));
    expect(offOf(seg)).toEqual([]);
    expect(planOf(deriveDesign({ segments: [seg] }, null), { segments: [seg] })!.off).toEqual([]);
  });
});
