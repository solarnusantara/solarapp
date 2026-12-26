// Projects drawn before obstacles had shapes and edges their own setback must get exactly the same modules.
// The snapshot was recorded with the code from before those were added.
import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../PVLayout";
import * as fixtures from "../defaultProjectsData";
import { sampleLayout } from "../v2/sample";

/** Count and a hash of every module position, ids left out. */
const print = (panels: Array<{ x: number; y: number; w: number; h: number; rot?: number }>) => {
  let h = 2166136261;
  for (const c of panels.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.w},${p.h},${p.rot ?? 0};`).join("")) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `${panels.length}:${h.toString(16)}`;
};
const fill = (l: any) => (l?.segments ?? []).filter((s: any) => s.polygon?.length > 2).map((s: any) => print(generatePanelsForSegment(s, l.obstacles ?? [], l.walkways ?? []))).join(" ");

const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const seg = (more: any) => ({ id: "s", name: "S", polygon: box(0, 0, 60000, 30000), orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWidth: 1134, moduleHeight: 2382, moduleWatts: 580, panels: [], visible: true, ...more });
const made = [
  seg({}), seg({ rotation: 17 }), seg({ rotation: -35, setback: 900, slopeNorth: 20, tilt: 30 }),
  seg({ polygon: [{ x: 0, y: 0 }, { x: 40000, y: 0 }, { x: 40000, y: 15000 }, { x: 22000, y: 15000 }, { x: 22000, y: 30000 }, { x: 0, y: 30000 }], tableRows: 2, rowSpacing: 800, groupCols: 4, colSpacing: 600 }),
  seg({ polygon: [{ x: 0, y: 0 }, { x: 30000, y: 4000 }, { x: 34000, y: 25000 }, { x: 3000, y: 21000 }], service: { mm: 1000, dir: 270 } }),
];
const keep = { obstacles: [{ id: 1, x: 8000, y: 6000, w: 3000, h: 2000, label: "a" }], walkways: [{ id: "w", x: 0, y: 12000, w: 60000, h: 800 }] };

describe("old projects", () => {
  it("shipped layouts place the same modules", () => {
    const all = Object.entries(fixtures).filter(([, v]) => (v as any)?.segments).map(([name, v]) => `${name} ${fill(v)}`);
    expect({ all, sample: fill(sampleLayout()) }).toMatchSnapshot();
  });
  it("turned, notched, slanted and serviced roofs place the same modules", () => {
    expect(made.map((s) => [fill({ segments: [s] }), fill({ segments: [s], ...keep })])).toMatchSnapshot();
  });
});
