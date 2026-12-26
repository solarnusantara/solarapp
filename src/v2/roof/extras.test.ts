import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { boqCsv, boqTotals, counted, designLines, mergeBoq, toStored } from "../boq";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { planOf } from "../drawings";
import { ruleWarnings } from "./warn";
import { loadNotes } from "../mountingParts";
import { zonesRequest } from "../roofZones.data";
import { ballastPlan } from "./ballast";
import { ladderOf, laddersOf, onEdge, putLadder } from "./ladder";
import { SPAN_EXAMPLE, applySpanTable, parseSpanCsv, spanNote, spansFor } from "./span";
import { bomExample, readVendorBom, vendorGeometry } from "./vendor";

const polygon = [{ x: 0, y: 0 }, { x: 14000, y: 0 }, { x: 14000, y: 9000 }, { x: 0, y: 9000 }];
const seg: any = { id: "a", name: "A", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true };
seg.panels = generatePanelsForSegment(seg).map((p, i) => ({ ...p, id: i + 1 }));
const doc = (settings: object = {}, over: object = {}): any => ({ segments: [seg], site: { coordinates: { lat: -6, lng: 107 } }, settings: { mounting: { supportSpacingM: 1.5 }, ...settings }, ...over });
const lines = (l: any) => designLines(deriveDesign(l, null), l);
const setOf = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!;
const text = (l: any, no: string) => setOf(l).sheets.find((s) => s.no === no)?.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");
const ballasted = doc({ roofZones: { edgeM: 1.5, ballastKg: 20, engineer: "Ir. Contoh" }, ballast: { per: { corner: 4, edge: 3, interior: 2 }, pad: "Karet 10 mm" } });

describe("ballast", () => {
  const plan = ballastPlan(ballasted, planOf(deriveDesign(ballasted, null), ballasted)!.supports)!;
  it("places blocks on every base by zone and the bill carries the same sum", () => {
    expect(plan.bases.length).toBeGreaterThan(10);
    expect(new Set(plan.bases.map((b) => b.zone))).toEqual(new Set(["corner", "edge", "interior"]));
    const sum = plan.bases.reduce((n, b) => n + b.blocks!, 0);
    expect(plan.blocks).toBe(sum);
    expect(lines(ballasted).find((l) => l.id === "sync-ballast")!.quantity).toBe(sum);
    expect(lines(ballasted).find((l) => l.id === "sync-pad")!.quantity).toBe(plan.bases.length);
    expect(text(ballasted, "PV-008")).toContain(`${sum.toLocaleString("id-ID")} blok`);
    expect(text(ballasted, "PV-008")).toContain("POTONGAN SATU ALAS PEMBERAT");
  });
  it("asks instead of guessing when a zone has no number, and is absent from old projects", () => {
    const half = doc({ roofZones: { edgeM: 1.5 }, ballast: { per: { interior: 2 } } });
    expect(lines(half).find((l) => l.id === "sync-ballast")!.quantity).toBeNull();
    expect(lines(doc()).some((l) => l.id === "sync-ballast" || l.id === "sync-pad" || l.id === "sync-ladder")).toBe(false);
    expect(setOf(doc()).sheets.some((s) => ["PV-008", "PV-009", "PV-010"].includes(s.no))).toBe(false);
  });
  it("warns when a base is nearer the edge than asked", () => {
    const l = doc({ ...ballasted.settings, rules: { padEdgeM: 3 } });
    expect(ruleWarnings(l, deriveDesign(l, null)).map((w) => w.id)).toContain("rule-drain");
  });
});

describe("access ladder", () => {
  it("stands on the roof edge and reaches the plan, its sheet and the bill", () => {
    expect(onEdge(doc(), { x: 5000, y: 300 })).toEqual({ x: 5000, y: 0 });
    const l = putLadder(doc({ building: { eaveM: 6 }, ladder: { type: "cage", widthMm: 500 } }), { x: -200, y: 4000 }, "l1");
    expect(laddersOf(l)).toMatchObject([{ x: 0, y: 4000, tag: "TG1" }]);
    expect(text(l, "PV-001")).toContain("TG1");
    expect(text(l, "PV-009")).toContain("naik 6000");
    expect(lines(l).find((x) => x.id === "sync-ladder")).toMatchObject({ quantity: 1, specification: "Tetap, dengan sangkar pengaman, tinggi 6,00 m" });
    expect(ladderOf(null)).toEqual({});
  });
});

describe("vendor span table", () => {
  const csv = "angin_ms;zona;bentang_m\n30;tengah;1,8\n30;tepi;1,4\n30;sudut;1,0\n40;tengah;1,2\n40;tepi;1,0\n40;sudut;0,8";
  const { table } = parseSpanCsv(csv, "Rel X") as any;
  it("takes the next wind speed up and never reads past the table", () => {
    expect(spansFor(table, 33)).toEqual({ windMs: 40, spans: { interior: 1.2, edge: 1, corner: 0.8 } });
    expect(spansFor(table, 50)).toBeNull();
  });
  it("fills the spacings and prints the table name on the mounting sheet", () => {
    const { doc: l } = applySpanTable(doc({ mounting: { windMs: 28 } }), table);
    expect(l.settings.mounting.supportSpacingM).toBe(1.8);
    expect(l.settings.roofZones.cornerSpacingM).toBe(1);
    expect(spanNote(l)).toContain("Rel X, angin 30 m/s");
    expect(text(l, "PV-003")).toContain("Rel X");
  });
  it("says what is wrong with a file it cannot read", () => {
    expect(parseSpanCsv("a,b\n1,2", "x")).toHaveProperty("error");
    expect(parseSpanCsv("wind_ms,zone,span_m\n30,atas,1", "x")).toHaveProperty("error");
  });
});

describe("racking vendor round trip", () => {
  const d = deriveDesign(doc(), null), g = vendorGeometry(d, doc());
  const bom = { vendor: "V", geometryId: g.geometryId, moduleCount: g.moduleCount, rows: [{ code: "R1", description: "Rel 4 m", unit: "btg", quantity: 24 }] };
  it("takes the maker's rows into the bill", () => {
    const got = readVendorBom(JSON.stringify(bom), "b.json", g) as any;
    const l = doc({ vendorBom: got.bom });
    expect(lines(l).find((x) => x.id === "sync-vendor-0")).toMatchObject({ description: "Rel 4 m", quantity: 24, from: "BOM V" });
  });
  it("takes over our estimated mounting lines without counting them twice, and gives them back", () => {
    const got = readVendorBom(JSON.stringify(bom), "b.json", g) as any, plain = doc(), withBom = doc({ vendorBom: got.bom });
    const price = (l: any, stored: any[]) => mergeBoq(lines(l), stored), priced = toStored(price(plain, []).map((r) => ({ ...r, unitPrice: 1000 })));
    const rows = price(withBom, priced), rail = rows.find((r) => r.id === "sync-mt-rail")!;
    expect(rail.replaced).toBe(true);
    expect(counted(rows).some((r) => r.id.startsWith("sync-mt-") && r.category === "Mounting")).toBe(false);
    expect(boqTotals(rows).goods).toBe(boqTotals(counted(rows)).goods);
    expect(boqCsv(rows)).not.toContain(rail.description);
    const saved = toStored(rows);
    expect(saved.find((r) => r.id === "sync-mt-rail")).toMatchObject({ quantity: 0, unitPrice: 1000 });
    expect(price(plain, saved).find((r) => r.id === "sync-mt-rail")).toMatchObject({ unitPrice: 1000, quantity: price(plain, []).find((r) => r.id === "sync-mt-rail")!.quantity });
  });
  it("refuses a bill for another drawing and marks one that has gone stale", () => {
    expect(readVendorBom(JSON.stringify({ ...bom, moduleCount: g.moduleCount - 1 }), "b", g)).toHaveProperty("error");
    expect(readVendorBom(JSON.stringify({ ...bom, geometryId: "x" }), "b", g)).toHaveProperty("error");
    expect(readVendorBom("code,qty", "b", g)).toHaveProperty("error");
    const moved = doc({ vendorBom: bom }, { segments: [{ ...seg, panels: seg.panels.slice(1) }] });
    expect(lines(moved).find((x) => x.id === "sync-vendor-0")!.from).toContain("layout sudah berubah");
  });
});

describe("frame and footing sheet", () => {
  it("shows profile and footing sizes with the engineer's name", () => {
    const l = doc({ members: { column: "CNP 100", footingL: 500, footingW: 500, footingD: 700 }, roofZones: { engineer: "Ir. Contoh" } });
    const t = text(l, "PV-010")!;
    for (const x of ["CNP 100", "panjang 500", "dalam 700", "Ir. Contoh"]) expect(t).toContain(x);
  });
});

describe("equipment fence", () => {
  it("is drawn on the plan and billed by the length of the drawing", () => {
    const l = doc({}, { roofLines: { f: { kind: "fence", points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2000 }] } } });
    expect(setOf(l).sheets.find((s) => s.no === "PV-001")!.ents.some((e) => e.l === "PAGAR")).toBe(true);
    expect(lines(l).find((x) => x.id === "sync-kit-fence")).toMatchObject({ quantity: 6, unit: "m" });
  });
});

describe("one ballast truth", () => {
  const sure = doc({ ...ballasted.settings, mounting: { supportSpacingM: 1.5, railKgPerM: 1 }, roofZones: { ...ballasted.settings.roofZones, friction: 0.6, safety: 1.5, ballastSource: "M", blocks: { a: 999 } } });
  const bill = (l: any) => lines(l).find((x) => x.id === "sync-ballast")?.quantity;
  it("gives the wind check, the dead load note and the bill the same number", () => {
    const d = deriveDesign(sure, null), sum = bill(sure)!;
    const s = zonesRequest(sure, d)!.scene.structural.segments[0];
    expect(s.ballast!.block_count).toBe(sum);
    expect(loadNotes(d, sure, 30).join(" ")).toContain(`pemberat ${(sum * 20).toLocaleString("id-ID")} kg`);
  });
  it("still loads the roof when sliding cannot be checked, and is not understated while the count is open", () => {
    const loose = doc({ ...sure.settings, roofZones: { edgeM: 1.5, ballastKg: 20 } });
    const s = zonesRequest(loose, deriveDesign(loose, null))!.scene.structural.segments[0], bare = zonesRequest(doc({ mounting: sure.settings.mounting }), deriveDesign(loose, null))!.scene.structural.segments[0];
    expect(s.ballast).toBeNull();
    expect(s.racking_mass_kg!.value - bare.racking_mass_kg!.value).toBeCloseTo(bill(loose)! * 20);
    const open = doc({ ...loose.settings, ballast: { per: { interior: 2 } } });
    expect(zonesRequest(open, deriveDesign(open, null))!.scene.structural.segments[0].racking_mass_kg).toBeNull();
  });
  it("keeps a project that typed blocks per segment", () => {
    const typed = doc({ roofZones: { ballastKg: 20, blocks: { a: 40 } } });
    expect(bill(typed)).toBe(40);
  });
});

describe("example tables", () => {
  it("are read back once filled in", () => {
    const span = SPAN_EXAMPLE.replace(";tengah;", "40;tengah;1,2").replace(";tepi;", "40;tepi;1,0").replace(";sudut;", "40;sudut;0,8");
    expect((parseSpanCsv(span, "x") as any).table.rows).toHaveLength(3);
    const g = { geometryId: "00ff00ff00ff00ff", moduleCount: 12 };
    const got = readVendorBom(`${bomExample(g)}R1;Rel 4 m;btg;24\r\n`, "PT Rel.csv", g) as any;
    expect(got.bom).toMatchObject({ vendor: "PT Rel", rows: [{ code: "R1", description: "Rel 4 m", unit: "btg", quantity: 24 }] });
    expect(readVendorBom(`${bomExample(g)}R1;Rel;btg;\r\n`, "a.csv", g)).toHaveProperty("error");
  });
});

describe("ballast plan of a large roof", () => {
  const big: any = { ...seg, polygon: [{ x: 0, y: 0 }, { x: 110000, y: 0 }, { x: 110000, y: 80000 }, { x: 0, y: 80000 }], panels: [] };
  big.panels = generatePanelsForSegment(big).map((p, i) => ({ ...p, id: i + 1 }));
  const l = doc(ballasted.settings, { segments: [big] });
  it("gives every base its own count on enlarged continuation sheets, or says how many have none", () => {
    const bases = ballastPlan(l, planOf(deriveDesign(l, null), l)!.supports)!.bases.length;
    expect(bases).toBeGreaterThan(600);
    const t0 = performance.now(), sheets = setOf(l).sheets.filter((s) => s.no.startsWith("PV-008"));
    expect(performance.now() - t0).toBeLessThan(15000);
    const counts = sheets.slice(1).flatMap((s) => s.ents.filter((e) => e.k === "text" && e.l === "FONDASI")).length;
    const unlabelled = sheets.slice(1).reduce((n, s) => n + Number(/(\d[\d.]*) alas di lembar ini tidak diberi angka/.exec(text(l, s.no)!)?.[1].replace(/\./g, "") ?? 0), 0);
    expect(sheets.length).toBeGreaterThan(1);
    expect(counts + unlabelled).toBe(bases);
    expect(counts / bases).toBeGreaterThan(0.95);
    expect(text(l, "PV-008")).toContain("PV-008-2");
  });
});

describe("vendor files say what they change", () => {
  it("keeps the estimate lines the user ticks beside a partial bill", () => {
    const l = doc({ mounting: { supportSpacingM: 1.5 } }), g = vendorGeometry(deriveDesign(l, null), l);
    const vendorBom = { vendor: "V", geometryId: g.geometryId, rows: [{ code: "R", description: "Rel vendor", unit: "batang", quantity: 10 }] };
    const all = lines(doc({ mounting: { supportSpacingM: 1.5 }, vendorBom })).filter((x) => x.replaced);
    expect(all.length).toBeGreaterThan(2);
    const kept = lines(doc({ mounting: { supportSpacingM: 1.5 }, vendorBom: { ...vendorBom, keep: [all[0].id] } }));
    expect(kept.find((x) => x.id === all[0].id)!.replaced).toBeUndefined();
    expect(kept.filter((x) => x.replaced)).toHaveLength(all.length - 1);
  });
  it("names the columns it read and uses the edge and corner spans", () => {
    const got = parseSpanCsv("Kecepatan angin (m/s);Zona atap;Jarak antar dudukan (m);Catatan\r\n40;tengah;1,4;a\r\n40;tepi;1;b\r\n40;sudut;0,7;c\r\n", "Tabel V") as { table: any };
    const { doc: after, note } = applySpanTable({ settings: { mounting: { windMs: 40 }, roofZones: { edgeM: 1.5 } } }, got.table);
    expect(after.settings.roofZones).toMatchObject({ edgeSpacingM: 1, cornerSpacingM: 0.7 });
    expect(note).toContain("tepi 1 m, sudut 0,7 m");
    expect(note).toContain("Tidak dibaca: Catatan");
    expect(applySpanTable({ settings: { mounting: { windMs: 40 } } }, got.table).note).toContain("lebar zona tepi");
  });
});
