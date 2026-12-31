import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { AUTHENTIC_PV_MODULES } from "../pvDatabase";
import { FORMULA, GENERIC, basisOf, basisText, lineBasis } from "./basis";
import { boqCsv, designLines, mergeBoq, toStored } from "./boq";
import { deriveDesign } from "./design";
import { takeoffOf } from "./ground";
import { DEFAULT_MOUNTING, mountingInputs, railRuns, takeoff, type Box } from "./mounting";
import { SHEETS, SOURCE_KEY, applySheet, dropStale, mismatch, sheetOf, sheetText } from "./mountingCatalog";
import { mountingRows } from "./mountingRows";
import { MOUNT_GROUPS } from "./mountingSite";

const table = (cols: number, w: number, h: number): Box[] => Array.from({ length: 2 * cols }, (_, i) => ({ x: (i % cols) * (w + 20), y: Math.floor(i / cols) * (h + 20), w, h }));
const sheet = (id: string) => SHEETS.find((s) => s.id === id)!;
const design = (over: object = {}, seg: Partial<FieldSegment> = {}) => {
  const s = { id: "a", name: "A", color: "#fff", polygon: [{ x: 0, y: 0 }, { x: 18_500, y: 0 }, { x: 18_500, y: 20_000 }, { x: 0, y: 20_000 }], orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, panels: [], visible: true, ...seg } as FieldSegment;
  const layout: any = { settings: over, segments: [{ ...s, panels: generatePanelsForSegment(s) }] };
  const d = deriveDesign(layout, null);
  // An empty drawing would let every loop below pass without looking at anything.
  if (!d.modules) throw new Error("the test drawing has no modules");
  return { layout, d };
};

describe("our count against the packing list of two makers", () => {
  it("Antai Ground Mounting Kits, 2×9", () => {
    const t = takeoffOf(true, table(9, 1134, 2278), { ...DEFAULT_MOUNTING, railStockM: 3.7 });
    // The list has 10 splices where the joints need 8; the origin text says so.
    expect(t).toMatchObject({ modules: 18, rails: 4, bars: 12, midClamps: 32, endClamps: 8, splices: 8 });
    expect(FORMULA.splice).toContain("Kit Antai 2×9 berisi 10, hitungan ini 8");
  });
  it("Schletter PvMax-S Energy Kit, 2×11", () => {
    expect(takeoff(railRuns(table(11, 1134, 2278)), DEFAULT_MOUNTING)).toMatchObject({ modules: 22, midClamps: 40, endClamps: 8 });
  });
});

describe("the catalog", () => {
  it("names a document, a page and a link for every entry, and only fills fields that exist and accept the number", () => {
    const fields = MOUNT_GROUPS.flatMap((g) => g.fields);
    for (const s of SHEETS) {
      expect(s.title && s.edition && s.page && /^https:\/\//.test(s.url!), s.id).toBeTruthy();
      expect(s.notes.length, s.id).toBeGreaterThan(0);
      for (const [k, v] of Object.entries(s.site ?? {})) { const f = fields.find((x) => x.key === k)!; expect(v >= f.min! && v <= f.max!, `${s.id} ${k}`).toBe(true); }
    }
    expect(new Set(SHEETS.map((s) => s.id)).size).toBe(SHEETS.length);
  });
  it("holds a clamp zone only for its own module and length", () => {
    const of = (id: string) => { const m = AUTHENTIC_PV_MODULES.find((x) => x.id === id)!; return { module: m, moduleWidthMm: m.widthMm, moduleHeightMm: m.heightMm, ground: false } as any; };
    expect(mismatch(sheet("longi-lr5-72hth"), of("longi-lr5-72hth-580m"))).toBeNull();
    expect(mismatch(sheet("jinko-72hl4-bdv"), of("jinko-jkm620n-72hl4-bdv"))).toBeNull();
    expect(mismatch(sheet("jinko-72hl4-bdv"), of("longi-lr5-72hth-580m"))).toBe("untuk tipe modul lain");
    // The drawing of the maker is for 2.333 mm; the module in our catalog is 2.278 mm.
    expect(mismatch(sheet("ja-jam72d40-lb"), of("ja-solar-jam72d40-585"))).toContain("2333");
    expect(mismatch(sheet("antai-ground-2x9"), { ...of("jinko-jkm620n-72hl4-bdv"), ground: true })).toContain("2300 × 1200");
  });
  it("keeps the numbers of the Jinko zone inside a quarter ± 50 mm", () => {
    const { clampMinMm, clampMaxMm } = sheet("jinko-72hl4-bdv").site!;
    expect(clampMinMm!).toBeGreaterThanOrEqual(2382 / 4 - 50); expect(clampMaxMm!).toBeLessThanOrEqual(2382 / 4 + 50);
  });
});

describe("choosing a document", () => {
  it("fills numbers and name, swaps them, and takes both out again", () => {
    const a = applySheet({ mounting: { wastePct: 3 }, siteData: { lvmdpM: 9 } }, "rail", "k2-sr36-415");
    expect(a.mounting).toEqual({ wastePct: 3, railStockM: 4.15, railKgPerM: 0.76 });
    expect(sheetOf("rail", { settings: a } as any)!.id).toBe("k2-sr36-415");
    const b = applySheet(a, "rail", "k2-sr63-610");
    expect(sheetOf("rail", { settings: b } as any)!.id).toBe("k2-sr63-610");
    expect(applySheet(b, "rail", "")).toEqual({ mounting: { wastePct: 3 }, siteData: { lvmdpM: 9 } });
  });
  it("drops the name once a number is typed over, and leaves a typed source alone", () => {
    const a = applySheet({}, "clamp", "longi-lr5-72hth");
    expect(dropStale(a)).toBe(a);
    const typed = dropStale({ ...a, siteData: { ...a.siteData, clampMaxMm: 620 } });
    expect(typed.siteData).toEqual({ clampMinMm: 400, clampMaxMm: 620 });
    const own = { siteData: { railSource: "Manual rel X, hal. 4", maxRailM: 12 } };
    expect(dropStale(own)).toBe(own);
  });
  it("makes the existing check say that a rail at a quarter lies outside the LONGi zone", () => {
    const panels = table(9, 1134, 2278), zone = { ...DEFAULT_MOUNTING, ...sheet("longi-lr5-72hth").site };
    expect(takeoff(railRuns(panels), zone).issues.map((x) => x.code)).toContain("clamp");
    expect(takeoff(railRuns(panels), { ...zone, railOffsetMm: 450 }).issues.map((x) => x.code)).not.toContain("clamp");
  });
});

describe("what a line rests on", () => {
  const steel = { system: "Ground-mounted", mounting: { legs: 1, postSpanM: 3, clearanceM: 1, foundation: "pile" } };
  it("says generic with an origin on every mounting quantity, on a roof and on the ground", () => {
    for (const { d, layout } of [design(), design(steel, { tableRows: 2, rowSpacing: 1500 } as any)]) {
      const { quantities } = mountingRows(d, layout);
      for (const q of quantities) { expect(q.basis!.source, q.item).toBeNull(); expect(q.basis!.formula, q.item).toMatch(/^Asal rumus: /); }
      for (const l of designLines(d, layout).filter((x) => x.category === "Mounting" || x.category === "Cable")) expect(l.basis, l.id).toBeTruthy();
    }
  });
  it("names the document for the rail once chosen, and not for the posts", () => {
    const { d, layout } = design(applySheet(steel, "rail", "antai-ground-2x9"), { tableRows: 2, rowSpacing: 1500, moduleHeight: 2278 } as any);
    expect(mountingInputs(layout).railStockM).toBe(3.7);
    for (const p of ["rail", "splice", "clamp"] as const) expect(basisOf(p, d, layout).source).toBe(sheetText(sheet("antai-ground-2x9")));
    expect(basisOf("frame", d, layout).source).toBeNull();
  });
  it("does not offer a roof rail as a purlin on the ground", () => {
    const { d, layout } = design(applySheet(steel, "rail", "k2-sr36-415"), { tableRows: 2, rowSpacing: 1500 } as any);
    expect(basisOf("rail", d, layout)).toMatchObject({ source: null, note: expect.stringContaining("hanya untuk atap") });
  });
  it("does not let an end rule or a module manual pass as data of the rail or the clamp", () => {
    const end = design(applySheet({}, "rail", "antai-pitched"));
    expect(basisOf("rail", end.d, end.layout)).toMatchObject({ source: null, note: expect.stringContaining("tidak ada di dokumen itu") });
    const zone = design({ siteData: { clampSource: "Manual modul X, hal. 9" } });
    expect(basisText(basisOf("clamp", zone.d, zone.layout))).toContain(`${GENERIC}. Zona jepit dari Manual modul X`);
  });
  it("goes back to generic when the document is for another module size", () => {
    const { d, layout } = design(applySheet(steel, "rail", "antai-ground-2x9"), { tableRows: 2, rowSpacing: 1500 } as any);
    expect(Math.max(d.moduleWidthMm, d.moduleHeightMm)).toBe(2382);
    expect(basisOf("rail", d, layout)).toMatchObject({ source: null, note: expect.stringContaining("2300") });
    expect(basisOf("clamp", d, layout).source).toBeNull();
  });
  it("reaches the CSV and never the stored list", () => {
    const { d, layout } = design(), rows = mergeBoq(designLines(d, layout), []);
    expect(boqCsv(rows)).toContain(GENERIC); expect(boqCsv(rows).split("\n")[0]).toContain("Dasar data,Asal rumus");
    expect(toStored(rows).some((r) => "basis" in r)).toBe(false);
    expect(lineBasis("sync-pv", d, layout)).toBeNull();
  });
  it("points every kind at a field that exists", () => {
    const keys = MOUNT_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
    for (const k of Object.values(SOURCE_KEY)) expect(keys).toContain(k);
  });
});
