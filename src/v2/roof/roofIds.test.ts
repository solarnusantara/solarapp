// Older drawings repeat module ids from roof to roof: purlins and zones are found by roof and id.
import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { designLines } from "../boq";
import { deriveDesign } from "../design";
import { takeoffOf } from "../ground";
import { mountingInputs } from "../mounting";
import { strength } from "./strength";
import { roof } from "./strength.fixture";

/** Two equal roofs with the same module ids, purlins 1200 mm on one and 600 mm on the other. */
function two() {
  const base = roof().settings;
  const l = roof({ member: { ...base.member, purlinSpacingM: undefined }, purlins: { a: { dir: "Searah lereng", pitchMm: 1200, firstMm: 0 }, b: { dir: "Searah lereng", pitchMm: 600, firstMm: 0 } } });
  const b = structuredClone(l.segments[0]);
  Object.assign(b, { id: "b", name: "Atap B" });
  b.polygon = b.polygon.map((p: any) => ({ x: p.x + 40000, y: p.y }));
  b.panels = b.panels.map((p: any) => ({ ...p, x: p.x + 40000 }));
  l.segments.push(b);
  return l;
}

describe("modules of two roofs with the same ids", () => {
  it("counts each roof's own supports in the drawings and the BoQ", () => {
    const l = two(), d = deriveDesign(l, null);
    expect(takeoffOf(false, d.roofPanels, mountingInputs(l)).supports).toBe(160);
    expect(strength(d, l).feet).toHaveLength(160);
    expect(designLines(d, l).find((x) => x.id === "sync-mt-support")!.quantity).toBe(160);
  });
  it("are never given the same id again", () => {
    const seg: any = { id: "a", name: "A", visible: true, polygon: roof().segments[0].polygon, panels: [], tilt: 10, azimuth: 0, gap: 20, setback: 300, orientation: "portrait", moduleWidth: 1134, moduleHeight: 2382, moduleWatts: 650 };
    const ids = ["a", "b"].flatMap((id) => generatePanelsForSegment({ ...seg, id }, [], []).map((p) => p.id));
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
