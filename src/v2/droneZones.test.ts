import { describe, expect, it } from "vitest";
import { buildFrame } from "../engine/sceneAdapter";
import { generatePanelsForSegment } from "../PVLayout";
import { deriveDesign } from "./design";
import { applyReading, dsmRequest, foundObjects, type Reading } from "./drone";
import { sampleLayout } from "./sample";
import { clampMark, zoneInputs, zoneNotes, zonesRequest } from "./roofZones.data";

const layout = () => { const l = sampleLayout(); return { ...l, obstacles: [{ ...l.obstacles[0], x: l.segments[0].polygon[0].x + 5000, y: l.segments[0].polygon[0].y + 5000 }] }; };
const at = { groundM: 20, eastM: 0, northM: 0 };
const fit = (x = {}) => ({ tilt_deg: 6.04, azimuth_deg: 179.96, height_m: 8, rms_m: 0.02, on_plane: 0.9, coverage: 1, keepouts: [{ id: "1", height_above_roof_m: 2.456 }], objects: [], other_objects: 0, ...x });
const reading = (x = {}): Reading => ({ low_elevation_m: 20, high_elevation_m: 30, cell_m: 0.05, roofs: [{ id: "seg-contoh", fit: fit(x) }] });

describe("bingkai kanvas", () => {
  it("bolak-balik ke titik yang sama, juga pada kanvas yang diputar", () => {
    const site = { coordinates: { lat: -6.3, lng: 107.1 }, rotationDeg: 33, cropPaddingM: 5, polygonPoints: [{ lat: -6.3, lng: 107.1 }, { lat: -6.301, lng: 107.101 }], boxes: [{ rotationAngle: 33 }] };
    for (const l of [layout(), { ...layout(), site }]) { const f = buildFrame(l as any), [x, y] = f.toCanvas(...f.toEnu(12345, 6789)); expect(x).toBeCloseTo(12345, 3); expect(y).toBeCloseTo(6789, 3); }
  });
});
describe("drone", () => {
  it("mengirim atap dan penghalang di atasnya, dan menolak tanpa lokasi", () => {
    const r = dsmRequest(layout(), at);
    expect(r.roofs).toHaveLength(1); expect(r.roofs[0].keepouts.map((k) => k.id)).toEqual(["1"]); expect(r.ground_elevation_m).toBe(20);
    expect(() => dsmRequest({ ...layout(), site: null }, at)).toThrow("lokasi");
  });
  it("menawarkan benda baru saja, di tempatnya", () => {
    const l = layout(), f = buildFrame(l), o = l.obstacles[0], ring = (x: number, y: number) => [[x, y], [x + 2000, y], [x + 2000, y + 1000], [x, y + 1000]].map(([a, b]) => f.toEnu(a, b));
    const found = foundObjects(l, reading({ objects: [{ polygon_enu: ring(o.x + 100, o.y + 100), height_above_roof_m: 1, area_m2: 2 }, { polygon_enu: ring(o.x + 9000, o.y), height_above_roof_m: 1.234, area_m2: 2 }] }));
    expect(found).toEqual([{ roof: "seg-contoh", x: o.x + 9000, y: o.y, w: 2000, h: 1000, heightM: 1.23, areaM2: 2 }]);
  });
  it("menerapkan yang dicentang saja, lalu menyusun ulang modul", () => {
    const l = layout(), full = { ...l, segments: [{ ...l.segments[0], panels: generatePanelsForSegment(l.segments[0], l.obstacles, []) }] };
    const none = applyReading(full, reading(), { roofs: [], heights: false, objects: [] }).doc;
    expect(none.segments![0].tilt).toBe(l.segments[0].tilt); expect(none.obstacles).toEqual(full.obstacles); expect(none.segments![0].panels).toHaveLength(full.segments[0].panels.length);
    const p = full.segments[0].panels[40], { doc } = applyReading(full, reading(), { roofs: ["seg-contoh"], heights: true, objects: [{ roof: "seg-contoh", x: p.x, y: p.y, w: 3000, h: 3000, heightM: 1, areaM2: 9 }] });
    expect(doc.segments![0]).toMatchObject({ tilt: 6, azimuth: 180 }); expect(doc.obstacles!.map((o: any) => [o.id, o.heightM])).toEqual([[1, 2.46], [2, 1]]); expect((doc.obstacles![1] as any).label).toBe("Dari drone 1");
    expect(doc.segments![0].panels.length).toBeLessThan(full.segments[0].panels.length);
  });
});
describe("angin per zona", () => {
  const of = (settings: object) => { const l = layout(); const doc = { ...l, segments: [{ ...l.segments[0], panels: generatePanelsForSegment(l.segments[0], l.obstacles, []) }], settings: { ...l.settings, ...settings } }; return zonesRequest(doc, deriveDesign(doc, null)); };
  it("mengirim kosong untuk yang belum diisi, bukan angka karangan", () => {
    const s = of({})!.scene.structural;
    expect(s).toMatchObject({ basic_wind_speed: null, seismic: null, engineer: null }); expect(s.segments[0]).toMatchObject({ wind_pressure: null, attachments: null, ballast: null, racking_mass_kg: null, exposure: null, building_height_m: 9 }); // the height entered in the survey is the building height everywhere
  });
  it("mengirim isian bersama sumbernya", () => {
    const c = { uplift: 1, down: 0.5, shear: 0.2 };
    const s = of({ mounting: { windMs: 32, heightM: 9, exposure: "C", railKgPerM: 0.8, supportSpacingM: 1.2 }, survey: { capacityKnM2: 0.980665 }, roofZones: { edgeM: 2, coef: { interior: c, edge: c, corner: c }, coefSource: " Ir. A ", windSource: "Peta", capacitySource: "Gambar", clampUpliftN: 3000, clampShearN: 1000, clampSource: "Datasheet" } })!.scene.structural, g = s.segments[0];
    expect(s.basic_wind_speed).toEqual({ value: 32, source: "Peta" }); expect(g.exposure).toBe("c"); expect(g.allowable_added_load_kg_m2!.value).toBeCloseTo(100, 6);
    expect(g.wind_pressure).toMatchObject({ edge_width_m: 2, source: "Ir. A" }); expect(g.attachments!.count).toBeGreaterThan(100); expect(g.racking_mass_kg!.value).toBeGreaterThan(100);
  });
  it("menilai hisap dan geser klem sendiri-sendiri, dan membagi beban dengan luas modul", () => {
    expect([clampMark(2432, 1500), clampMark(261, 900), clampMark(null, 900)]).toEqual(["fail", "pass", "not_computed"]);
    const r = of({})!, n = r.scene.modules.length; expect(r.scene.structural.segments[0].module_area_m2 / n).toBeCloseTo(1.134 * 2.382, 2);
  });
  it("menyebut tiap kekurangan sekali, dengan kalimat", () => {
    expect(zoneInputs(null).blocks).toEqual({});
    expect(zoneNotes({ velocity_pressure_n_m2: null, warnings: ["BASIC_WIND_SPEED_MISSING", "KODE_BARU:x"], segments: [{ allowable_added_load_kg_m2: null, warnings: ["BASIC_WIND_SPEED_MISSING"] } as any] })).toEqual(["Isi kecepatan angin dasar di Struktur dan mounting.", "KODE_BARU", "Isi kapasitas atap di Survey dan sumbernya di sini."]);
  });
});
