import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { deriveDesign } from "./design";
import { designLines } from "./boq";
import { planOf } from "./drawings";
import { drawingSet } from "./cad/set";
import { groundParts, groundTables, groundTakeoff, noShadeGapM, postPoints, runsOf, sectionOf, takeoffOf } from "./ground";
import { DEFAULT_MOUNTING, type MountingInputs } from "./mounting";
import { mountingRows } from "./mountingRows";
import { reportMeta, stringChecks } from "./report";
import { picturesOf } from "./pictures";
import { TOOLS, breakerTool, cableTool, fromProject, protectionTool, stringTool, toInverter, trayTool } from "./toolsCalc";

const start = (id: string) => TOOLS.find((t) => t.id === id)!.start;
const seg = (x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "a", name: "A", color: "#fff", polygon: [{ x: 0, y: 0 }, { x: 18_500, y: 0 }, { x: 18_500, y: 20_000 }, { x: 0, y: 20_000 }], orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, panels: [], visible: true, ...x });
const steel: MountingInputs = { ...DEFAULT_MOUNTING, legs: 2, postSpanM: 3, clearanceM: 1, foundation: "pile" };

describe("tables on the ground", () => {
  const s = seg({ tableRows: 2, rowSpacing: 1500 }), panels = generatePanelsForSegment(s);
  it("leaves the free distance after every second row", () => {
    const rows = [...new Set(panels.map((p) => p.y))].sort((a, b) => a - b);
    // 2 rows of 2,382 with 20 between, then 1,500.
    expect(rows.slice(0, 4)).toEqual([0, 2402, 6284, 8686]);
    expect(panels.length).toBe(rows.length * 16);
  });
  it("does not change a layout without table settings", () => {
    const at = (x: Partial<FieldSegment>) => generatePanelsForSegment(seg(x)).map((p) => [p.x, p.y]);
    expect(at({ tableRows: 3 })).toEqual(at({}));
    expect(new Set(at({}).map((p) => p[1])).size).toBe(8);
  });
  it("counts tables, frames, posts and foundations by hand", () => {
    const tables = groundTables(runsOf(true, panels));
    expect(tables.map((t) => t.runs.length)).toEqual([2, 2, 2]);
    // 16 modules and 15 gaps: 18,444 m, so 7 bays of at most 3 m and 8 frames.
    expect(groundTakeoff(tables, steel)).toEqual({ tables: 3, mostRows: 2, frames: 24, posts: 48, foundations: 48 });
    expect(groundTakeoff(tables, { ...steel, foundation: "strip" }).foundations).toBe(24);
    expect(groundTakeoff(tables, DEFAULT_MOUNTING)).toMatchObject({ frames: null, posts: null, foundations: null });
    expect(postPoints(tables, steel)).toHaveLength(48);
    expect(takeoffOf(true, panels, steel)).toMatchObject({ rails: 12, midClamps: 180, endClamps: 24, supports: 48 });
  });
  it("runs purlins along the table for landscape modules too", () => {
    const flat = generatePanelsForSegment(seg({ orientation: "landscape", tableRows: 2, rowSpacing: 1500 }));
    expect(runsOf(true, flat).every((r) => r.along === "x")).toBe(true);
  });
  it("keeps halves of a row beside an obstacle on tables of their own", () => {
    const cut = panels.filter((p) => p.x < 6000 || p.x > 11_000);
    expect(groundTables(runsOf(true, cut))).toHaveLength(6);
  });
  const layout: any = { settings: { system: "Ground-mounted", mounting: steel }, segments: [{ ...s, panels }] }, d = deriveDesign(layout, null);
  it("draws the side view to scale", () => {
    const part = groundParts(layout, d)[0], v = sectionOf(part, steel)!;
    expect(v.slopeM).toBeCloseTo(4.784, 3);
    expect(v.riseM).toBeCloseTo(4.784 * Math.sin(Math.PI / 18), 4);
    // Free ground is the drawn 1,5 m plus what the tilt saves.
    expect(v.gapM).toBeCloseTo(1.5 + 4.784 * (1 - Math.cos(Math.PI / 18)), 3);
    expect(sectionOf(part, DEFAULT_MOUNTING)).toBeNull();
  });
  it("feeds the drawings, the quantities and the BoQ with the same posts", () => {
    const plan = planOf(d, layout)!;
    expect(d.ground).toBe(true);
    expect(plan.posts).toHaveLength(48);
    const set = drawingSet({ design: d, layout, project: null })!, sheet = set.sheets.find((x) => x.no === "PV-003")!;
    expect(sheet.ents.filter((e) => e.k === "circle" && e.l === "TIANG")).toHaveLength(48 + 1); // and one in the legend
    expect(set.sheets.map((x) => x.no)).toContain("PV-004");
    expect(mountingRows(d, layout).quantities.find((r) => r.item === "Tiang")!.value).toBe("48");
    expect(designLines(d, layout).find((l) => l.id === "sync-mt-post")!.quantity).toBe(48);
    expect(designLines(d, layout).some((l) => l.id === "sync-mt-support")).toBe(false);
  });
  it("asks for more distance the steeper the shadow falls", () => {
    // Facing north at 7° south, the June sun stands in front: 09.00 is the worst hour.
    const need = noShadeGapM(-7, 0, 1);
    expect(need).toBeGreaterThan(0.5); expect(need).toBeLessThan(1.5);
    expect(noShadeGapM(-7, 0, 2)).toBeCloseTo(2 * need, 6);
  });
});

describe("a module typed by hand", () => {
  it("is not mistaken for the module chosen before", () => {
    const s = seg({ moduleId: "manual", moduleWatts: 333, panels: generatePanelsForSegment(seg()) });
    const d = deriveDesign({ settings: { moduleId: "longi-lr5-72hgd-580m" }, segments: [s] } as any, null);
    expect(d.module).toBeNull(); expect(d.moduleChosen).toBe(false);
    expect(d.dcKwp).toBeCloseTo((s.panels.length * 333) / 1000, 6);
  });
});

describe("report", () => {
  it("knows which string lengths the inverter takes", () => {
    const w = stringChecks({ modules: 18, vocColdV: 918, vmpHotV: 684, maxDcV: 1100, mpptMinV: 580, mpptMaxV: 1000 });
    expect([w.shortest, w.longest]).toEqual([16, 21]);
    expect(w.rows.map((r) => [r.n, r.ok])).toEqual([[14, false], [15, false], [16, true], [17, true], [18, true], [19, true], [20, true], [21, true], [22, false]]);
  });
  it("never makes up an emission factor", () => {
    expect(reportMeta(null)).toMatchObject({ co2: null, hidden: [] });
    expect(reportMeta({ settings: { report: { co2: 0, hidden: "x", pictures: 4 } } } as any)).toMatchObject({ co2: null, hidden: [] });
    expect(picturesOf({ settings: { report: { pictures: 4 } } } as any)).toEqual([]);
  });
});

describe("quick tools", () => {
  it("every calculator answers its own example without holes", () => {
    for (const t of TOOLS) {
      for (const g of t.groups) for (const x of g.fields) { expect(t.start[x.key], `${t.id} ${x.key}`).toBeGreaterThanOrEqual(x.min); expect(t.start[x.key]).toBeLessThanOrEqual(x.max); }
      expect(JSON.stringify(t.run(t.start)), t.id).not.toMatch(/NaN|Infinity|undefined|∞/);
    }
  });
  it("splits modules over strings and hands them to the inverter", () => {
    const r = stringTool(start("string"));
    // Voc at 20 °C is 50,83 V: 21 fit under 1100 V. Vmp at 65 °C is 37,05 V: at least 6. 32 modules make 2 × 16.
    expect(r.cards[0].value).toBe("6 sampai 21"); expect(r.cards[1].value).toBe("2 × 16");
    expect(r.checks.every((c) => c.check === "ok")).toBe(true);
    expect(toInverter(start("string"))).toMatchObject({ strings: 2, per: 16, vocCold: 813.2, vmpHot: 592.8 });
    expect(toInverter({ ...start("string"), modules: 31 })).toBeNull();
  });
  it("picks the smallest cable that carries the current and keeps the drop", () => {
    const r = cableTool({ ...start("cable"), kind: 1, kw: 100, length: 60, maxDrop: 2 });
    // 147,3 A × 1,25 = 184,1 A: 70 mm² carries 207 A; drop 1,16 %.
    expect(r.cards[0]).toMatchObject({ value: "70" }); expect(r.cards[2].value).toBe("1,16");
    expect(cableTool({ ...start("cable"), kind: 1, kw: 100, length: 60, maxDrop: 2, kGroup: 0.7 }).cards[0].value).toBe("120");
  });
  it("matches hand counts for breaker, tray and protection", () => {
    expect(breakerTool(start("breaker")).cards[0].value).toBe("200");
    expect(breakerTool({ ...start("breaker"), rating: 160 }).checks[0].check).toBe("error");
    // 12 × 28,27 + 4 × 380,13 + 2 × 78,54 = 2.016,9 mm²; at 40 % that is 5.042 mm², just over 100 × 50.
    expect(trayTool(start("tray")).cards.map((c) => c.value)).toEqual(["150", "2.017", "5.042"]);
    expect(protectionTool(start("protection")).cards[0].value).toBe("Tidak perlu");
    expect(protectionTool({ ...start("protection"), parallel: 4 }).cards[0].value).toBe("25");
  });
  it("takes only known values from a project", () => {
    const d = deriveDesign({ settings: {}, segments: [seg({ panels: generatePanelsForSegment(seg()) })] } as any, null), p = fromProject(d)!;
    for (const [id, v] of Object.entries(p)) for (const k of Object.keys(v)) expect(start(id), `${id} ${k}`).toHaveProperty(k);
    expect(fromProject(deriveDesign(null, null))).toBeNull();
  });
});
