import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { roofTables, tableWarnings } from "./tables";

const polygon = [{ x: 0, y: 0 }, { x: 14000, y: 0 }, { x: 14000, y: 20000 }, { x: 0, y: 20000 }];
const doc = (over: object): any => {
  const seg: any = { id: "a", name: "A", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, ...over };
  seg.panels = generatePanelsForSegment(seg).map((p, i) => ({ ...p, id: i + 1 }));
  return { segments: [seg], site: { coordinates: { lat: -6, lng: 107 } }, settings: { survey: { roofType: "Dak beton" } } };
};
const sheet = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((s) => s.no === "PV-004")!;
const words = (l: any) => sheet(l).ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");

describe("tilted frame on a flat roof", () => {
  it("warns while the rows of a table are not entered", () => {
    const l = doc({}), [t] = roofTables(l, deriveDesign(l, null));
    expect(t.entered).toBeNull();
    expect(t.joined).toBeGreaterThan(4);
    expect(tableWarnings(l, deriveDesign(l, null))[0]).toContain("baris per meja belum diisi");
    expect(words(l)).toContain("PERINGATAN");
  });
  it("draws tables of the entered rows with the gap between them", () => {
    const l = doc({ tableRows: 2, rowSpacing: 800 }), d = deriveDesign(l, null), [t] = roofTables(l, d);
    expect(t.rows).toBe(2);
    expect(t.slopeM).toBeCloseTo(2 * 1.134 + 0.02, 3);
    expect(t.gapM).toBeGreaterThan(0.7);
    expect(tableWarnings(l, d)).toEqual([]);
    expect(words(l)).toContain("celah antar meja");
    expect(words(l)).not.toContain("PERINGATAN");
  });
  it("cuts rows that touch and says there is no passage", () => {
    const l = doc({ tableRows: 2 }), d = deriveDesign(l, null);
    expect(roofTables(l, d)[0].rows).toBe(2);
    expect(tableWarnings(l, d)[0]).toContain("menempel");
  });
});
