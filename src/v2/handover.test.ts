import { describe, expect, it } from "vitest";
import { strFromU8 } from "fflate";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { designLines } from "./boq";
import { cableList, trayLegs } from "./cad/cables";
import { handover, moreSheets, setOut } from "./cad/more";
import { drawingSet } from "./cad/set";
import { signCsv, signList, shutdownSteps } from "./cad/signs";
import { deriveDesign } from "./design";
import { attachmentsOf, noteOf } from "./docsData";
import { planOf } from "./drawings";
import { inverterRows } from "./electrical";
import { extraFiles, safeName, unwrapFile, wrapFile } from "./extraFiles";
import { pinsOf } from "./pins";

const seg = (w = 40000, h = 15000): FieldSegment => {
  const s = { id: "a", name: "A", color: "#fff", polygon: [{ x: 5000, y: 5000 }, { x: 5000 + w, y: 5000 }, { x: 5000 + w, y: 5000 + h }, { x: 5000, y: 5000 + h }], orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, edgeSetbacks: [null, null, 900, null], moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, slopeNorth: 0 } as unknown as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s).map((p, i) => ({ ...p, id: i + 1 })) };
};
const doc = (more: any = {}, s = seg()): any => ({ settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000 }, segments: [s], ...more });
const pins = { sitePins: { l: { kind: "lvmdp", x: 60000, y: 30000 }, e: { kind: "electrode", x: 2000, y: 30000 }, bad: { kind: "nope", x: 1, y: 1 }, worse: { kind: "meter", x: "1", y: 2 } } };
const of = (layout: any) => { const d = deriveDesign(layout, null), rows = inverterRows(d), plan = planOf(d, layout)!, list = cableList(d, rows); return { design: d, layout, plan, rows, list, legs: trayLegs(d, layout, list), project: null, turn: 0, energy: false }; };
const text = (set: ReturnType<typeof drawingSet>, no: string) => set!.sheets.find((s) => s.no === no)!.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");
const setOf = (layout: any) => drawingSet({ design: deriveDesign(layout, null), layout, project: null });

describe("places on the plan", () => {
  it("reads only whole entries and gives them tags", () => {
    expect(pinsOf(doc(pins)).map((p) => p.tag)).toEqual(["E1", "LVMDP"]);
    expect(pinsOf(doc())).toEqual([]);
  });
  it("takes the length of the main cable from the drawing and puts the electrode on EL-003", () => {
    const with_ = of(doc(pins)), without = of(doc());
    expect(without.list.cables.find((c) => c.tag === "WA0")?.lengthM ?? null).toBeNull();
    expect(with_.list.cables.find((c) => c.tag === "WA0")!.lengthM!).toBeGreaterThan(5);
    expect(text(setOf(doc(pins)), "EL-003")).toContain("E1");
    expect(designLines(with_.design, with_.layout).find((l) => l.id === "sync-earth")!.quantity).toBe(1);
  });
});

describe("hand-over sheets", () => {
  const layout = doc(pins), c = of(layout);
  it("dimensions each block from its left and bottom edge", () => {
    const s = setOut(c.plan, 0)!;
    expect([s.fromLeft, s.gapX, s.gapY]).toEqual([500, 20, 20]);
    expect(s.fromBottom).toBeGreaterThanOrEqual(900);
    expect(s.pitchY).toBe(s.moduleH + 20);
  });
  it("states both values on PV-001 when the edges differ", () => expect(text(setOf(layout), "PV-001")).toContain("500 sampai 900"));
  it("sets out a turned roof the same way", () => {
    const flat = seg(), turned = { ...flat, rotation: 25, edgeSetbacks: undefined, panels: [] as any } as unknown as FieldSegment;
    const spin = (p: { x: number; y: number }) => ({ x: p.x * Math.cos(0.4363323) - p.y * Math.sin(0.4363323), y: p.x * Math.sin(0.4363323) + p.y * Math.cos(0.4363323) });
    turned.polygon = flat.polygon.map(spin);
    turned.panels = generatePanelsForSegment(turned).map((p, i) => ({ ...p, id: i + 1 }));
    const s = setOut(of(doc({}, turned)).plan, 0)!;
    expect(s.gapX).toBeGreaterThanOrEqual(19); expect(s.gapX).toBeLessThanOrEqual(21);
    expect(s.fromLeft).toBeGreaterThanOrEqual(499);
  });
  it("counts the signs in the CSV the way the sheet does", () => {
    const signs = signList(c);
    expect(signCsv(signs).split("\n")).toHaveLength(signs.length + 1);
    expect(signs.find((s) => s.id === "strings")!.count).toBe(2 * c.design.solution!.totalStrings);
    expect(signList(of(doc({ settings: { ...layout.settings, signs: { dc: "Tulisan sendiri" } } }))).find((s) => s.id === "dc")!.text).toBe("Tulisan sendiri");
    expect(shutdownSteps(c.rows, 1)[0]).toContain("QA0");
  });
  it("prints a typed note and keeps the starting text otherwise", () => {
    const typed = { ...layout, settings: { ...layout.settings, notes: { general: "Catatan khusus lokasi ini." } } };
    expect(noteOf(typed, "scope")).toContain("Pasokan");
    expect(text(setOf(typed), "GN-004")).toContain("Catatan khusus lokasi ini.");
  });
  it("turns a part of the hand-over file to Ada once its file is attached", () => {
    const state = (l: any) => handover({ design: deriveDesign(l, null), layout: l, rows: c.rows }).find((r) => r.part === "Datasheet komponen")!.state;
    expect(state(layout)).toBe("Belum");
    const attached = { ...layout, settings: { ...layout.settings, attachments: [{ id: "weather-x1234567", kind: "datasheet", name: "a.pdf" }, { id: 3 }] } };
    expect(attachmentsOf(attached)).toHaveLength(1);
    expect(state(attached)).toBe("Ada");
    expect(handover({ design: c.design, layout, rows: c.rows })).toHaveLength(8);
  });
  it("gives the lists and attached files for the package, and says which file is missing", async () => {
    const pdf = new Uint8Array([37, 80, 68, 70, 0, 255]);
    const back = unwrapFile(await (await wrapFile(new File([pdf], "a.pdf", { type: "application/pdf" }))).text());
    expect([...back]).toEqual([...pdf]);
    const attached = { ...layout, settings: { ...layout.settings, attachments: [{ id: "weather-x1234567", kind: "datasheet", name: "../a.pdf" }, { id: "weather-gone1234", kind: "test", name: "b.pdf" }] } };
    const out = await extraFiles(c.design, attached, async (f) => (f.name === "b.pdf" ? null : back));
    expect([...out["lampiran/L1 -a.pdf"]]).toEqual([...pdf]);
    expect(strFromU8(out["daftar/jadwal-kabel.csv"])).toContain("WD1.01+");
    expect(strFromU8(out["daftar/lampiran.csv"])).toContain("Tidak terambil");
    expect(strFromU8(out["daftar/kelengkapan-dokumen.csv"])).toContain("Datasheet komponen,Ada");
    expect(Object.keys(out).every((k) => /^(daftar|lampiran)\//.test(k))).toBe(true);
    expect(safeName("..")).toBe("berkas");
  });
  it("draws nothing extra for a project without modules, and stays quick for a plant", () => {
    expect(setOf({ settings: {}, segments: [] })).toBeNull();
    const big = doc({ settings: { system: "Ground-mounted", areaWidth: 400000, areaHeight: 300000 } }, seg(160000, 100000));
    const t = performance.now(), x = of(big), sheets = moreSheets(x);
    expect(x.design.modules).toBeGreaterThan(4000);
    expect(sheets.filter((s) => s.id.startsWith("schedule")).length).toBeGreaterThan(3);
    expect(performance.now() - t).toBeLessThan(8000);
  }, 30000);
});
