import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../../PVLayout";
import { deriveDesign } from "../design";
import { inverterRows, protection } from "../electrical";
import { cablePath, cableRun } from "../../pv/cableRoute";
import { designLines } from "../boq";
import { cableList, scheduleCsv, trayLegs } from "./cables";

const seg = (): FieldSegment => {
  const s = { id: "a", name: "A", color: "#fff", polygon: [{ x: 5000, y: 5000 }, { x: 45000, y: 5000 }, { x: 45000, y: 17000 }, { x: 5000, y: 17000 }], orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, slopeNorth: 0 } as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s) };
};
const doc = (more: any = {}, siteData: any = {}): any => ({ settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000, siteData }, segments: [seg()], ...more });
const tray = { roofLines: [{ id: "t", kind: "tray", points: [{ x: 4000, y: 4000 }, { x: 46000, y: 4000 }, { x: 46000, y: 30000 }] }] };
const of = (layout: any) => { const d = deriveDesign(layout, null), rows = inverterRows(d); return { d, rows, list: cableList(d, rows), layout }; };

describe("cable routes", () => {
  it("gives a path as long as the length it claims, with and without a tray", () => {
    const trays = [tray.roofLines[0].points];
    for (const t of [[], trays]) {
      const r = cablePath({ x: 10000, y: 9000 }, { x: 50000, y: 32000 }, t);
      expect(r.pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - r.pts[i].x, p.y - r.pts[i].y), 0)).toBeCloseTo(r.mm, 6);
      expect(cableRun({ x: 10000, y: 9000 }, { x: 50000, y: 32000 }, t).mm).toBe(r.mm);
    }
  });
});

describe("cable schedule", () => {
  const a = of(doc()), b = of(doc(tray));
  it("has a plus and a minus for every string, and AC, PE, main and earth cables", () => {
    expect(a.list.cables.filter((c) => c.kind === "dc")).toHaveLength(a.d.solution!.totalStrings * 2);
    expect(a.list.cables.filter((c) => c.kind === "ac")).toHaveLength(a.rows.length);
    expect(a.list.cables.map((c) => c.tag)).toEqual(expect.arrayContaining(["WD1.01+", "WD1.01-", "WA1", "PE1", "WA0", "G1"]));
    expect(scheduleCsv(a.list).split("\n")).toHaveLength(a.list.cables.length + 1);
  });
  it("sends each string through a tray once one is drawn", () => {
    const dc = (x: typeof a) => x.list.cables.filter((c) => c.kind === "dc").map((c) => c.lengthM);
    expect(dc(b)).not.toEqual(dc(a));
    expect(b.list.cables.filter((c) => c.kind === "dc").some((c) => c.route!.tray)).toBe(true);
  });
  it("adds up to the DC cable in the bill of materials", () => {
    const total = a.list.cables.filter((c) => c.kind === "dc").reduce((n, c) => n + c.lengthM!, 0);
    const line = designLines(a.d, a.layout).find((l) => l.id === "sync-dc-cable")!;
    expect(Math.abs(line.quantity! - total)).toBeLessThanOrEqual(1);
  });
  it("changes the voltage drop with the chosen string cable", () => {
    const four = of(doc({ electricalConfig: { stringCableId: "4-Cu" } }));
    expect(four.list.cables[0].type).toContain("4");
    expect(four.rows[0].dcDropPct).toBeGreaterThan(a.rows[0].dcDropPct);
  });
  it("works out the tray fill only from a size and a limit somebody gave", () => {
    const bare = trayLegs(b.d, b.layout, b.list);
    expect(bare.some((t) => t.dc > 0)).toBe(true);
    expect(bare.every((t) => t.check !== "warn")).toBe(true);
    expect(bare.find((t) => t.dc > 0)!.fillPct).toBeNull();
    const sized = of(doc(tray, { trayWmm: 100, trayHmm: 50, trayFillPct: 1 })), legs = trayLegs(sized.d, sized.layout, sized.list), leg = [...legs].sort((x, y) => y.areaMm2! - x.areaMm2!)[0];
    const here = sized.list.cables.filter((c) => c.route?.use);
    expect(leg.fillPct).toBeCloseTo((leg.areaMm2! / 5000) * 100, 9);
    expect(leg.check).toBe("warn");
    expect(leg.needWidthMm).toBe(Math.ceil(leg.areaMm2! / (0.01 * 50)));
    expect(here.length).toBeGreaterThan(0);
  });
  it("asks for nothing more once short circuit, inverter and site data are filled", () => {
    const full = of(doc({}, { trafoKva: 1000, trafoUkPct: 5, gridSkMva: 250, gridXr: 7, trafoPkKw: 10.5, trafoTapPct: 0, trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", trafoCableRuns: 4, invFaultA: 180, lvmdpM: 40, lvmdpMainA: 1600, lvmdpBusA: 2000, dcIsolator: "Bawaan inverter", dcSpd: "Bawaan inverter", moduleMaxFuseA: 25, earthOhm: 2 }));
    const p = protection(full.d, full.rows, 0)!;
    expect([...p.dc, ...p.ac, ...p.earth].filter((r) => r.check === "need").map((r) => r.item)).toEqual([]);
  });
  it("is empty for a project without modules", () => {
    const d = deriveDesign({ settings: { system: "Rooftop" }, segments: [] } as any, null);
    expect(cableList(d, inverterRows(d))).toEqual({ cables: [], strings: [] });
    expect(trayLegs(d, null, { cables: [], strings: [] })).toEqual([]);
  });
  it("names the same worst voltage drop in the check, the inverter row and the schedule", () => {
    const d = deriveDesign(doc(), null), worst = Math.max(...cableList(d, inverterRows(d)).cables.filter((c) => c.kind === "dc").map((c) => c.dropPct!));
    expect(Math.max(...inverterRows(d).map((r) => r.dcDropPct))).toBeCloseTo(worst, 6);
    expect(d.solution!.validations.find((v) => v.id === "vdrop")!.detail).toContain(`DC ${worst.toFixed(2).replace(".", ",")} % di string`);
  });
});
