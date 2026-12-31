import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../../PVLayout";
import { designLines } from "../boq";
import { deriveDesign } from "../design";
import { takeoffOf } from "../ground";
import { mountingInputs } from "../mounting";
import { num } from "../format";
import { loadNotes } from "../mountingParts";
import { toDxf } from "./dxfOut";
import { drawingSet } from "./set";
import { plant } from "./plantFixture";

const seg = (more: Partial<FieldSegment> = {}): FieldSegment => {
  const s = { id: "s", name: "S", color: "#fff", polygon: [{ x: 2000, y: 2000 }, { x: 26000, y: 2000 }, { x: 26000, y: 13000 }, { x: 2000, y: 13000 }], orientation: "portrait", tilt: 12, azimuth: 180, gap: 20, setback: 400, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, slopeNorth: 0, ...more } as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s).map((p, i) => ({ ...p, id: i + 1 })) };
};
const doc = (roofType: string | undefined, siteData: any = {}, more: any = {}, s: Partial<FieldSegment> = {}): any => ({
  settings: { system: "Rooftop", areaWidth: 60000, areaHeight: 40000, survey: { roofType, heightM: 6 }, siteData, mounting: { supportSpacingM: 1.4 }, ...more }, segments: [seg(s)],
});
const setOf = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!;
const allOf = (set: ReturnType<typeof setOf>) => [...set.sheets, ...set.off];
const text = (set: ReturnType<typeof setOf>, no: string) => allOf(set).find((s) => s.no === no)?.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");
const clean = (set: ReturnType<typeof setOf>) => {
  for (const s of set.sheets) {
    for (const e of s.ents) {
      for (const p of e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : [e]) if (!(p.x >= 0 && p.x <= 420 && p.y >= 0 && p.y <= 297)) throw new Error(`${s.no} keluar kertas ${p.x} ${p.y}`);
      if (e.k === "text" && /NaN|undefined|null|Infinity/.test(e.t)) throw new Error(`${s.no}: ${e.t}`);
    }
    expect(toDxf(s.ents, s.view)).not.toMatch(/NaN|Infinity/);
  }
};

describe("detail sheets", () => {
  it.each([["Metal, bentang lebar", "metal bergelombang"], ["Metal, standing seam", "standing seam"], ["Genteng", "genteng"], ["Dak beton", "dak beton"]])("draws only the attachment of %s", (roof, word) => {
    const set = setOf(doc(roof)), t = text(set, "PV-005")!.toLowerCase();
    expect(t).toContain(word);
    for (const other of ["metal bergelombang", "standing seam", "genteng", "dak beton"]) if (other !== word) expect(t).not.toContain(`di atap ${other}`);
    expect(t).toContain("kedap air"); expect(t).toContain("belum ada");
    expect(allOf(set).find((s) => s.no === "PV-005")!.missing.length).toBeGreaterThan(2);
    clean(set);
  });
  it("prints clamp overlap and torque as typed, with their source", () => {
    const t = text(setOf(doc("Genteng", { clampOverlapMm: 11, midTorqueNm: 17, endTorqueNm: 15, clampSource: "Manual M1", clampMinMm: 300, clampMaxMm: 400 })), "PV-005")!;
    expect(t).toContain("menutup bingkai 11 mm"); expect(t).toContain("torsi 17 Nm"); expect(t).toContain("torsi 15 Nm"); expect(t).toContain("Manual M1");
    // Rails at a quarter of 2278 mm are outside 300 to 400 mm.
    expect(t).toContain("DI LUAR zona");
  });
  it("shows tray, walkway, anchor and pad only when the project has them", () => {
    expect(allOf(setOf(doc("Genteng"))).some((s) => s.no.startsWith("CV-002"))).toBe(false);
    const l = { ...doc("Genteng", { padLmm: 2000, padWmm: 900, padHmm: 150 }), walkways: [{ id: "w", x: 2000, y: 12000, w: 20000, h: 600 }], roofLines: { a: { kind: "tray", points: [{ x: 0, y: 0 }, { x: 20000, y: 0 }] }, b: { kind: "safety", points: [{ x: 0, y: 500 }, { x: 20000, y: 500 }] } } };
    const set = setOf(l), t = `${text(set, "CV-002")} ${text(set, "CV-002-2")}`;
    for (const word of ["PENYANGGA TRAY", "JALUR JALAN", "ANGKUR TALI PENGAMAN", "DUDUKAN BETON"]) expect(t).toContain(word);
    clean(set);
  });
});

describe("sections and zones", () => {
  it("gives tilted rows on a flat roof their frame section, and a pitched roof none", () => {
    const flat = setOf(doc("Dak beton", { frameClearMm: 300 }, {}, { slopeNorth: undefined }));
    expect(text(flat, "PV-004")).toContain("depan 300"); clean(flat);
    expect(setOf(doc("Metal, bentang lebar")).sheets.some((s) => s.no === "PV-004")).toBe(false);
  });
  it("cuts the roof with its height and rows", () => expect(text(setOf(doc("Metal, bentang lebar")), "PV-006")).toContain("tinggi atap 6000"));
  it("draws the zones once their width is known, and not before", () => {
    expect(setOf(doc("Genteng")).sheets.some((s) => s.no === "ST-002")).toBe(false);
    const set = setOf(doc("Genteng", {}, { roofZones: { edgeM: 2, edgeSpacingM: 1, cornerSpacingM: 0.7 } }));
    expect(text(set, "ST-002")).toContain("Sudut"); clean(set);
  });
  it("names the engineer on the load sheet without calling anything approved", () => {
    const t = text(setOf(doc("Genteng", {}, { roofZones: { engineer: "B. Contoh", engineerNo: "77" } })), "ST-001")!;
    expect(t).toContain("B. Contoh"); expect(t).toContain("77"); expect(t).toContain("Tanda tangan"); expect(t).not.toContain("Persetujuan tercatat");
  });
  it("draws turned roofs, ground mount and nothing at all", () => {
    clean(setOf(doc("Metal, bentang lebar", {}, {}, { rotation: 30, azimuth: 210 })));
    const ground = { ...doc(undefined, {}, {}, { tilt: 10 }) }; ground.settings = { ...ground.settings, system: "Ground-mounted" };
    clean(setOf(ground));
    expect(drawingSet({ design: deriveDesign({ settings: {} } as any, null), layout: { settings: {} } as any, project: null })).toBeNull();
  });
  it("stays quick for a plant of thousands of modules", () => {
    const l = plant(3), d = deriveDesign(l, null), t = performance.now();
    drawingSet({ design: d, layout: l, project: null });
    expect(performance.now() - t).toBeLessThan(10000);
  }, 30000);
});

describe("small parts in the bill of quantities", () => {
  const lines = (l: any) => new Map(designLines(deriveDesign(l, null), l).map((x) => [x.id, x]));
  const count = (l: any) => takeoffOf(false, deriveDesign(l, null).roofPanels, mountingInputs(l));
  it("counts end caps and jumpers from the rails, and asks once for the rest", () => {
    const l = doc("Genteng"), t = count(l), b = lines(l);
    expect(b.get("sync-mp-endcap")!.quantity).toBe(2 * t.rails);
    expect(b.get("sync-mp-jumper")!.quantity).toBe(t.splices);
    expect(b.get("sync-mp-small")!.quantity).toBeNull();
  });
  it("multiplies the ratios of the packing list", () => {
    const l = doc("Dak beton", { boltPerClamp: 1, screwPerSupport: 4, padPerSupport: 1, clipPerModule: 2, lugPerRail: 1 }), t = count(l), b = lines(l);
    expect(b.get("sync-mp-bolt-clamp")!.quantity).toBe(t.midClamps + t.endClamps);
    expect(b.get("sync-mp-screw")!.quantity).toBe(4 * t.supports!);
    expect(b.get("sync-mp-pad")!.quantity).toBe(t.supports);
    expect(b.get("sync-mp-clip")!.quantity).toBe(2 * t.modules);
    expect(b.get("sync-mp-lug")!.quantity).toBe(t.rails);
  });
  it("counts tray supports and joints, and the walkway in metres", () => {
    const l = { ...doc("Genteng", { traySpanM: 1.5, trayLenM: 3, trayRunM: 15, walkMaterial: "Grating FRP" }), walkways: [{ id: "w", x: 0, y: 0, w: 12000, h: 600 }], roofLines: { a: { kind: "tray", points: [{ x: 0, y: 0 }, { x: 30000, y: 0 }] } } };
    const b = lines(l);
    expect(b.get("sync-mp-tray-support")!.quantity).toBe(21);
    expect(b.get("sync-mp-tray-splice")!.quantity).toBe(9);
    expect(b.get("sync-mp-tray-expand")!.quantity).toBe(1);
    expect(b.get("sync-mp-walk")).toMatchObject({ quantity: 12, unit: "m", description: "Grating FRP" });
  });
});

it("adds the entered clamp and support weights on the load sheet", () => {
  const l = doc("Genteng", { clampKg: 0.1, supportKg: 0.5 }), t = takeoffOf(false, deriveDesign(l, null).roofPanels, mountingInputs(l));
  const kg = 0.1 * (t.midClamps + t.endClamps) + 0.5 * t.supports!;
  expect(loadNotes(deriveDesign(l, null), l, null)[0]).toContain(`jumlah ${num((kg * 9.80665) / 1000, 2)} kN`);
});
