import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../../PVLayout";
import { deriveDesign } from "../design";
import { inverterRows, protection } from "../electrical";
import { overlap } from "../../pv/turned";
import { toDxf } from "./dxfOut";
import { LAYERS, Pen } from "./pen";
import { proposePins, unplaced, withPins } from "./place";
import { drawingSet } from "./set";
import { capacityClass, stringTests, utilityDocuments } from "./documents";
import { stringPlan, stringsText, unequal, type PvString } from "./strings";
import { planOf } from "../drawings";

const seg = (x: number, y: number, w: number, h: number, more: Partial<FieldSegment> = {}): FieldSegment => {
  const s = { id: `s${x}-${y}`, name: "S", color: "#fff", polygon: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], orientation: "landscape", tilt: 15, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, slopeNorth: 0, ...more } as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s) };
};
const doc = (...segments: FieldSegment[]): any => { let id = 0; return { settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000 }, segments: segments.map((s) => ({ ...s, panels: s.panels.map((p) => ({ ...p, id: ++id })) })) }; };
const two = () => doc(seg(5000, 5000, 56000, 15000, { azimuth: 90, tilt: 30 }), seg(42000, 22000, 17000, 9000));
const setOf = (layout: any) => drawingSet({ design: deriveDesign(layout, null), layout, project: null })!;

describe("strings on the roof", () => {
  const layout = two(), d = deriveDesign(layout, null), plan = planOf(d, layout)!, rows = inverterRows(d), per = d.solution!.chosenModulesPerString;
  const s = stringPlan(plan.modules, rows, per);
  it("uses every module once, and names the ones without a string", () => {
    const all = [...s.strings.flatMap((x) => x.at), ...s.spare];
    expect(new Set(all).size).toBe(d.modules); expect(all).toHaveLength(d.modules);
    expect(s.strings).toHaveLength(d.solution!.totalStrings);
    expect(s.spare).toHaveLength(rows.reduce((a, r) => a + r.unassigned, 0));
  });
  it("agrees with the modules counted per MPPT", () => {
    for (const r of rows) for (const m of r.mppt) expect(s.strings.filter((x) => x.inverter === r.index && x.mppt === m.mppt).reduce((a, x) => a + x.at.length, 0)).toBe(m.modules);
  });
  it("joins roof planes only with what is left over", () => {
    for (const r of rows) expect(s.strings.filter((x) => x.inverter === r.index && x.mixed).length).toBeLessThanOrEqual(1);
  });
  const of = (n: number, mppt: number): PvString => ({ name: `${n}`, key: `${n}`, seq: 1, inverter: 0, mppt, at: Array(n).fill(0), mixed: false, short: false });
  it("writes unequal strings as they are", () => expect(stringsText([of(14, 1), of(14, 1), of(6, 2)])).toBe("2 × 14 + 1 × 6"));
  it("finds a short string beside a long one on the same MPPT only", () => {
    expect(unequal([of(14, 1), of(6, 1)]).map((x) => x.name)).toEqual(["6"]);
    expect(unequal([of(14, 1), of(6, 2)])).toEqual([]);
  });
});

describe("places for the equipment", () => {
  it("proposes a free spot for each, and stops proposing once accepted", () => {
    const layout = two(), d = deriveDesign(layout, null), pins = proposePins(d)!;
    expect(unplaced(d)).toBe(true);
    for (const p of [...pins.inverterPins, pins.mdpPin!]) expect(d.panels.some((m) => overlap({ x: p.x - 500, y: p.y - 350, w: 1000, h: 700 }, m))).toBe(false);
    const after = deriveDesign(withPins(layout, pins), null);
    expect(unplaced(after)).toBe(false);
    // Fixing the places changes nothing else: cables and quantities were already worked out from them.
    expect(inverterRows(after).map((r) => r.acLengthM)).toEqual(inverterRows(d).map((r) => r.acLengthM));
    expect(after.solution!.acCable.id).toBe(d.solution!.acCable.id);
  });
  it("keeps clear of obstacles and moves along with the modules", () => {
    const free = deriveDesign(two(), null).solution!, at = free.inverterPins[0], block = { id: 1, name: "AC", x: at.x - 2000, y: at.y - 2000, w: 4000, h: 4000 };
    const s = deriveDesign({ ...two(), obstacles: [block] } as any, null).solution!;
    for (const p of [...s.inverterPins, s.mdpPin]) expect(overlap({ x: p.x - 500, y: p.y - 350, w: 1000, h: 700 }, block)).toBe(false);
    const moved = two() as any; for (const g of moved.segments) for (const m of g.panels) m.x += 50000;
    expect(deriveDesign(moved, null).solution!.inverterPins[0].x - at.x).toBeCloseTo(50000, -1);
  });
  it("drops fixed inverter places when their number changes", () => {
    const layout = two(), pins = proposePins(deriveDesign(layout, null))!, extra = { ...pins, inverterPins: [...pins.inverterPins, { id: "x", label: "x", x: 0, y: 0, userDragged: true }] };
    expect(unplaced(deriveDesign(withPins(layout, extra), null))).toBe(true);
  });
  it("keeps the ones somebody placed", () => {
    const layout = { ...two(), electricalConfig: { mdpPin: { id: "m", label: "MDP", x: 123, y: 456, userDragged: true } } };
    expect(proposePins(deriveDesign(layout, null))!.mdpPin).toMatchObject({ x: 123, y: 456 });
  });
});

describe("the feeder cable", () => {
  it.each([60, 200, 450])("is protected by its breaker and not larger than needed, %i modules", (n) => {
    const layout: any = { settings: { areaWidth: 90000, areaHeight: 90000 }, segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, visible: true, panels: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: (i % 30) * 1154, y: Math.floor(i / 30) * 2300, w: 1134, h: 2278 })) }] };
    const d = deriveDesign(layout, null), p = protection(d, inverterRows(d), 0)!, c = d.solution!.acCable;
    expect(c.ampacityA).toBeGreaterThanOrEqual(p.mccbA!);
    expect(c.ampacityA).toBeLessThan(p.mccbA! * 1.5 + 10);
  });
});

describe("the set", () => {
  const set = setOf(two());
  it("draws every sheet without a single place chosen", () => {
    expect(set.blocked).toEqual([]);
    expect(set.sheets.map((s) => s.no)).toEqual(["GN-001", "GN-002", "GN-003", "GN-004", "PV-001", "PV-002", "PV-003", "PV-003-A", "PV-003-A-2", "PV-003-B", "PV-003-B-2", "PV-007", "EL-001", "EL-002", "EL-003", "EL-004", "EL-005", "EL-006", "EL-007", "EL-007-2", "EL-008", "EL-008-T", "EL-009", "EL-009-T", "EL-010", "SG-001", "TS-001", "TS-002", "BQ-001", "DOC-001", "DOC-002"]);
    expect(set.off.map((s) => s.no)).toEqual(["PV-005", "PV-006-A", "PV-006-B", "CV-001", "ST-001"]);
    expect(set.sheets.find((s) => s.no === "EL-001")!.missing.map((m) => m.text).join()).toContain("Konfirmasi posisi");
  });
  it("keeps every line on the paper and every number real", () => {
    for (const s of set.sheets) for (const e of s.ents) {
      for (const p of e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : [e]) { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(420); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(297); }
      if (e.k === "text") expect(e.t).not.toMatch(/NaN|undefined|null|Infinity/);
    }
  });
  it("does not let the title block collide with the drawing", () => {
    for (const s of set.sheets) for (const e of s.ents) if (e.k === "line" && e.l === "PV_MODUL") for (const p of e.pts) expect(p.x > 230 && p.y > 241).toBe(false);
  });
  it("carries the owner and its logo on every sheet", () => {
    for (const s of set.sheets) { expect(s.ents.some((e) => e.k === "text" && e.t === "PT Tripower Solar Nusantara")).toBe(true); expect(s.ents.filter((e) => e.k === "area")).toHaveLength(3); }
  });
  it("numbers the sheets once each", () => expect(new Set(set.sheets.map((s) => s.no)).size).toBe(set.sheets.length));
  it("splits a big plant into more sheets", () => {
    const big = setOf(doc(...Array.from({ length: 6 }, (_, i) => seg((i % 3) * 80000, Math.floor(i / 3) * 90000, 70000, 80000, { slopeNorth: undefined }))));
    const no = big.sheets.map((s) => s.no);
    expect(no).toContain("PV-002-F"); expect(no).toContain("EL-001-P2-2");
    expect(new Set(no).size).toBe(no.length);
  });
  it("draws one module without an outline", () => expect(setOf({ settings: {}, panels: [{ id: 1, x: 0, y: 0, w: 2278, h: 1134 }] }).sheets.length).toBeGreaterThan(5));
});

describe("documents for the utility", () => {
  it.each([[9.9, 1], [10, 3], [100, 3], [100.1, 8], [500.1, 9], [3001, 10]])("asks at %d kWp for %i documents", (kwp, n) => expect(utilityDocuments(kwp, { energy: false, load: false, site: {} }).rows).toHaveLength(n));
  it("does not call a study done that nobody made", () => { expect(utilityDocuments(5000, { energy: true, load: false, site: {} }).rows.filter((r) => r[1] === "Ada")).toHaveLength(1); expect(utilityDocuments(5000, { energy: false, load: false, site: {} }).rows.some((r) => r[1] === "Ada")).toBe(false); expect(capacityClass(3000)).toBe(3); });
  it("gives every string its own line to test, with the voltage of its own length", () => {
    const layout = two(), d = deriveDesign(layout, null), s = d.solution!, plan = stringPlan(planOf(d, layout)!.modules, inverterRows(d), s.chosenModulesPerString), t = stringTests(s, plan);
    expect(t.rows).toHaveLength(plan.strings.length);
    t.rows.forEach((r, i) => expect(Number(r[4].replace(/\./g, "").replace(",", "."))).toBeCloseTo(plan.strings[i].at.length * s.moduleSpec.voc, 1));
  });
});

describe("DXF", () => {
  it("puts the roof at true size, y up, and enlarges only the letters", () => {
    const p = new Pen({ scale: 200, px: 50, py: 60, mx: 1000, my: 2000 });
    p.mBox("PV_MODUL", { x: 0, y: 0, w: 1134, h: 2382 }); p.mLine("REL", [{ x: 0, y: 595.5 }, { x: 1134, y: 595.5 }]); p.text(50, 60, "15° × Ø", { h: 2.5 });
    const pairs = toDxf(p.ents, p.view).trimEnd().split("\r\n"), text = pairs.join("|");
    expect(pairs.length % 2).toBe(0);
    expect(text).toContain("|10|1134|20|0|10|1134|20|-2382|10|0|20|-2382|"); expect(text).toContain("|8|REL|100|AcDbLine|10|0|20|-595.5|30|0|11|1134|21|-595.5|");
    expect(text).toContain("40|500|1|15\\U+00B0 \\U+00D7 \\U+00D8|");
  });
  it("gives every dashed layer its line type", () => {
    const p = new Pen(); for (const l of Object.keys(LAYERS) as Array<keyof typeof LAYERS>) p.line(l, [0, 0], [1, 1]);
    const text = toDxf(p.ents, p.view);
    for (const [n, l] of Object.entries(LAYERS)) if ("dash" in l) expect(text.split(`GARIS_${n}`).length).toBeGreaterThan(3);
  });
});
