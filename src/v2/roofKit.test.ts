import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { designLines } from "./boq";
import { drawingSet } from "./cad/set";
import { deriveDesign } from "./design";
import { ASSUMED, aisleTaps, lengthM, pointsAlong, proposeLines, roofLinesOf, supportFor } from "./roofKit";

const seg = (x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "a", name: "A", color: "#fff", polygon: [{ x: 0, y: 0 }, { x: 18_500, y: 0 }, { x: 18_500, y: 20_000 }, { x: 0, y: 20_000 }], orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 0, visible: true, moduleWatts: 590, moduleHeight: 2382, moduleWidth: 1134, ...x } as FieldSegment);
const doc = (x: Partial<FieldSegment> = {}, more: any = {}): any => { const s = seg(x); return { settings: {}, obstacles: [], walkways: [], segments: [{ ...s, panels: generatePanelsForSegment(s) }], ...more }; };
const line = (kind: string, ...p: number[][]) => ({ kind, points: p.map(([x, y]) => ({ x, y })) }) as any;
const boq = (l: any) => designLines(deriveDesign(l, null), l), at = (l: any, id: string) => boq(l).find((r) => r.id === `sync-kit-${id}`);

describe("lines on the roof", () => {
  it("measures them and puts points at both ends and in every corner", () => {
    const l = line("safety", [0, 0], [25_000, 0], [25_000, 12_000]);
    expect(lengthM(l)).toBeCloseTo(37, 6);
    expect(pointsAlong(l, 12)).toBe(1 + 3 + 1);
    expect(pointsAlong(line("safety", [0, 0], [24_000, 0]), 12)).toBe(3);
  });
  it("ignores a broken entry", () => { expect(roofLinesOf({ roofLines: { a: null, b: { kind: "x", points: [] }, c: line("pipe", [0, 0]), d: line("pipe", [0, 0], [1, 1]) } } as any).map((l) => l.id)).toEqual(["d"]); });
});

describe("proposed lines", () => {
  const side = (azimuth: number, rotationDeg = 0) => { const l = proposeLines(doc({ azimuth }, { site: { rotationDeg } })); expect(l.map((x) => x.kind).sort()).toEqual(["pipe", "safety", "tray"]); return l.find((x) => x.kind === "tray")!.points; };
  it("run along the upper side", () => {
    // y grows to the south: a field that falls to the south has its ridge at the small y.
    expect(side(180).every((p) => p.y === -200)).toBe(true);
    expect(side(0).every((p) => p.y > 18_000)).toBe(true);
    expect(side(90).every((p) => p.x === -200)).toBe(true);
    expect(side(270).every((p) => p.x > 18_000)).toBe(true);
  });
  it("leave a kind alone that is there already", () => {
    const l = doc({}, { roofLines: { p: line("pipe", [0, 0], [9000, 0]) } });
    expect(proposeLines(l).map((x) => x.kind).sort()).toEqual(["safety", "tray"]);
  });
  it("share the ridge of two roofs", () => {
    const a = seg({ azimuth: 0 }), b = seg({ id: "b", azimuth: 180, polygon: a.polygon.map((p) => ({ x: p.x, y: p.y + 20_600 })) }), far = seg({ id: "c", azimuth: 180, polygon: a.polygon.map((p) => ({ x: p.x, y: p.y + 60_000 })) });
    const l: any = { segments: [a, b, far].map((s) => ({ ...s, panels: generatePanelsForSegment(s) })) };
    expect(proposeLines(l).filter((x) => x.kind === "tray")).toHaveLength(2);
  });
  it("turn with a turned field", () => {
    const l = doc({ azimuth: 180 }), turned = { ...l, segments: [{ ...l.segments[0], azimuth: 210, panels: l.segments[0].panels.map((p: any) => ({ ...p, rot: 30 })) }] };
    const [a, b] = proposeLines(turned).find((x) => x.kind === "tray")!.points;
    expect((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toBeCloseTo(30, 1);
  });
});

describe("taps", () => {
  const l = doc(); l.segments[0].panels = l.segments[0].panels.map((p: any) => ({ ...p, x: p.x + Math.floor(p.x / 4616) * 600 }));
  it("are one per aisle that the pipe passes", () => {
    expect(aisleTaps(line("pipe", [0, -400], [30_000, -400]), l)).toBe(3);
    expect(aisleTaps(line("pipe", [0, -400], [6000, -400]), l)).toBe(1);
    expect(aisleTaps(line("pipe", [0, -9000], [30_000, -9000]), l)).toBeNull();
    expect(aisleTaps(line("pipe", [0, -400], [30_000, -400]), doc())).toBeNull();
  });
});

describe("in the BoQ", () => {
  it("has nothing of what nobody drew", () => { expect(boq(doc()).some((r) => r.id.startsWith("sync-kit-"))).toBe(false); });
  it("says when a spacing is assumed, and uses the given one", () => {
    const l = doc({}, { roofLines: { s: line("safety", [0, 0], [24_000, 0]), t: line("tray", [0, 0], [10_000, 0]) } });
    expect(at(l, "anchor")).toMatchObject({ quantity: 24 / ASSUMED.anchorM + 1, from: expect.stringContaining("Asumsi") });
    l.roofKit = { anchorM: 6, trayDropM: 8, trayMm: 300 };
    expect(at(l, "anchor")!.quantity).toBe(5); expect(at(l, "anchor")!.from).not.toContain("Asumsi");
    expect(at(l, "tray")).toMatchObject({ quantity: 18, description: "Tray kabel 300 mm" });
  });
  it("counts the mesh over skylights", () => { expect(at(doc({}, { obstacles: [{ id: 1, x: 0, y: 0, w: 1000, h: 12_000, label: "S", heightM: 0, type: "skylight" }] }), "mesh")!.quantity).toBeCloseTo(12, 6); });
  it("names the support by the roof", () => {
    const l = (roofType: string) => ({ settings: { survey: { roofType } } }) as any;
    expect(supportFor(l("Metal, standing seam")).spec).toContain("tanpa lubang");
    expect(supportFor(l("")).name).toBe("Dudukan atap");
  });
});

it("draws the lines with a legend, and says that a proposal is one", () => {
  const l = doc({ azimuth: 180 }); l.roofLines = Object.fromEntries(proposeLines(l).map((x, i) => [`l${i}`, x]));
  const s = drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((x) => x.no === "PV-001") ?? drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((x) => x.ents.some((e) => e.l === "TALI_PENGAMAN"))!;
  for (const k of ["TALI_PENGAMAN", "PIPA_AIR", "TRAY_KABEL"]) expect(s.ents.some((e) => e.k === "line" && e.l === k)).toBe(true);
  expect(JSON.stringify(s.ents)).toContain("usulan otomatis");
});
