import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { zonesRequest } from "../roofZones.data";
import { loadTable } from "../sheets";
import { deadLoad, loadWarnings } from "./deadLoad";
import { fingerprint, zoneFails, zoneLines } from "./zoneCheck";

const polygon = [{ x: 0, y: 0 }, { x: 14000, y: 0 }, { x: 14000, y: 9000 }, { x: 0, y: 9000 }];
const seg: any = { id: "a", name: "A", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true };
seg.panels = generatePanelsForSegment(seg).map((p, i) => ({ ...p, id: i + 1 }));
const roof = { edgeM: 1.5, ballastKg: 20, capacitySource: "Ahli" };
const doc = (settings: object = {}): any => ({ segments: [seg], site: { coordinates: { lat: -6, lng: 107 } }, settings: { survey: { capacityKnM2: 0.25 }, mounting: { supportSpacingM: 1.5, railKgPerM: 1 }, siteData: { clampKg: 0.1, supportKg: 0.5 }, roofZones: roof, ballast: { per: { corner: 4, edge: 3, interior: 2 } }, ...settings } });
const module_ = (l: any) => ({ ...l, settings: { ...l.settings, moduleKg: 28 } });
const sheet = (l: any, no: string) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((s) => s.no === no)!;
const words = (l: any, no: string) => sheet(l, no).ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");

describe("one dead load", () => {
  const l = doc(), d = deriveDesign(l, null), load = deadLoad(d, l);
  it("counts ballast, clamps and supports, and the wind check is sent the same weights", () => {
    const p = load.parts[0];
    expect(p.ballast!.kg).toBeGreaterThan(0);
    expect(p.knownKg).toBeCloseTo((p.modulesKg ?? 0) + p.railKg! + p.clampKg + p.supportKg + p.ballast!.kg!, 6);
    const s = zonesRequest(l, d)!.scene.structural.segments[0];
    expect(s.racking_mass_kg!.value).toBeCloseTo(p.railKg! + p.clampKg + p.supportKg + p.ballast!.kg!, 6);
  });
  it("fails a roof on what is known, even while the module weight is open", () => {
    expect(load.parts[0].over).toBe(true);
    expect(loadWarnings(load)[0]).toContain("melebihi kapasitas atap 0,25");
    expect(words(l, "ST-001")).toContain("PERINGATAN");
    expect(words(l, "PV-008")).toContain("PERINGATAN");
  });
  it("never drops ballast quietly while a zone has no number", () => {
    const half = doc({ ballast: { per: { interior: 2 } } }), open = deadLoad(deriveDesign(half, null), half);
    expect(open.parts[0]).toMatchObject({ totalKg: null, knM2: null });
    expect(loadWarnings(open).join(" ")).toContain("belum lengkap");
    expect(loadTable(deriveDesign(half, null), half).rows[0].slice(5, 7)).toEqual(["-", "-"]);
    expect(zonesRequest(half, deriveDesign(half, null))!.scene.structural.segments[0].racking_mass_kg).toBeNull();
    expect(words(half, "ST-001")).toContain("belum lengkap");
  });
  it("asks every roof for its own block count, zero included", () => {
    const two = { ...seg, id: "b", name: "B", panels: seg.panels.map((p: any) => ({ ...p, id: p.id + 1000 })) };
    const some: any = { ...doc({ ballast: undefined, roofZones: { ...roof, blocks: { a: 10 } } }), segments: [seg, two] };
    expect(deadLoad(deriveDesign(some, null), some).parts.map((p) => p.ballast!.kg)).toEqual([200, null]);
    some.settings.roofZones.blocks.b = 0;
    expect(deadLoad(deriveDesign(some, null), some).parts.map((p) => p.ballast!.kg)).toEqual([200, 0]);
  });
  it("says nothing on a roof without ballast that is within capacity", () => {
    const light = module_(doc({ ballast: undefined, roofZones: {}, survey: { capacityKnM2: 5 } }));
    expect(loadWarnings(deadLoad(deriveDesign(light, null), light))).toEqual([]);
    expect(words(light, "ST-001")).not.toContain("PERINGATAN");
  });
  it("warns that blocks on a sheet roof can slide", () => {
    const metal = doc({ survey: { capacityKnM2: 5, roofType: "Metal, bentang lebar" } });
    expect(loadWarnings(deadLoad(deriveDesign(metal, null), metal)).join(" ")).toContain("meluncur");
  });
});

describe("kept wind check", () => {
  const report: any = { segments: [{ field_segment_id: "a", ballast: { status: "fail", required_kg_per_block: 81.4, provided_kg_per_block: 20 }, attachment: null }] };
  it("is printed only while it describes this design", () => {
    const fails = zoneFails(report, () => "A");
    expect(fails[0]).toContain("perlu 81,4 kg");
    const l = doc(), key = fingerprint(JSON.stringify(zonesRequest(l, deriveDesign(l, null))));
    const kept = doc({ zoneCheck: { key, fails } });
    // Keeping the answer must not change the question.
    expect(fingerprint(JSON.stringify(zonesRequest(kept, deriveDesign(kept, null))))).toBe(key);
    expect(zoneLines(deriveDesign(kept, null), kept)).toEqual(fails);
    expect(words(kept, "ST-001")).toContain("81,4 kg");
    const moved = doc({ zoneCheck: { key, fails }, roofZones: { ...roof, ballastKg: 90 } });
    expect(zoneLines(deriveDesign(moved, null), moved)[0]).toContain("belum dijalankan");
  });
});
