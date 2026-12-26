import { describe, expect, it } from "vitest";
import { generatePanelsForSegment } from "../../PVLayout";
import { blockedBy } from "../../pv/moduleEdit";
import { deriveDesign } from "../design";
import { PRESETS, fireReport, presetRules, sourceOf } from "./fire";
import { findings, guardOf, roofEdges, ruleGaps, rulesOf, sides, blocks } from "./rules";

const polygon = [{ x: 0, y: 0 }, { x: 100000, y: 0 }, { x: 100000, y: 60000 }, { x: 0, y: 60000 }];
const seg: any = { id: "a", name: "A", polygon, orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, panels: [], visible: true };
const doc = (rules: object, more: object = {}): any => ({ segments: [seg], obstacles: [], settings: { system: "Rooftop", rules }, site: { coordinates: { lat: -6, lng: 107 } }, ...more });
const skylight = { id: 1, x: 20000, y: 20000, w: 2000, h: 4000, label: "Skylight", type: "skylight" };
const wall = { w: { kind: "firewall", points: [{ x: 50000, y: -1000 }, { x: 50000, y: 61000 }] } };

describe("fire rules bind placement", () => {
  const rules = { edgeM: 2.5, maxArrayM: 30, maxWidthM: 20, pathM: 1.5, skylightM: 1, hatchM: 3, wallM: 1, source: "uji" };
  const layout = doc(rules, { obstacles: [skylight], roofLines: wall, sitePins: { access: { kind: "access", x: 1000, y: 30000 } } });
  const panels = generatePanelsForSegment(seg, layout.obstacles, [], guardOf(layout, "a"));
  const filled = { ...layout, segments: [{ ...seg, panels }] };

  it("fills a roof so that nothing is left to flag", () => {
    expect(panels.length).toBeGreaterThan(100);
    expect(findings(filled).map((f) => f.code)).toEqual([]);
    expect(findings({ ...filled, segments: [{ ...seg, panels: generatePanelsForSegment(seg, layout.obstacles) }] }).map((f) => f.code)).toEqual(expect.arrayContaining(["edge", "array", "skylight", "hatch", "wall"]));
    for (const g of blocks(panels, 1500)) expect(sides(g).long).toBeLessThanOrEqual(30000 + 1);
  });
  it("refuses a module put by hand where the rules say none", () => {
    const p = { id: 1, x: 500, y: 30000, w: 1134, h: 2278, segmentId: "a" } as any;
    expect(blockedBy([p], seg, [seg], { obstacles: [], walkways: [], guard: () => guardOf(layout, "a") })).toContain("2,50 m ke tepi atap");
  });
  it("lets a person set a roof aside with a reason", () => {
    const waived = doc({ ...rules, waived: { a: "disetujui konsultan" } });
    expect(guardOf(waived, "a").clear).toEqual([]);
  });
});

describe("fire report", () => {
  it("lists missing data as missing and never as passed", () => {
    const got = fireReport(doc({}), deriveDesign(doc({}), null));
    expect(got.filter((f) => f.level === "missing").map((f) => f.id)).toEqual(expect.arrayContaining(["edge", "array", "vents", "access", "wall", "combust", "isolator", "cable"]));
  });
  it("carries the clause and the source of a ready-made set, and only numbers it names", () => {
    for (const p of PRESETS) { expect(p.clauses.length).toBeGreaterThan(0); expect(p.url).toMatch(/^https:/); expect(p.edition).toBeTruthy(); }
    const set = rulesOf(doc(presetRules("scdf", {})));
    expect(set).toMatchObject({ edgeM: 2.5, maxArrayM: 60, maxWidthM: 40, pathM: 1.5, preset: "scdf" });
    expect(sourceOf(set, "edgeM")).toContain("10.2.1");
    expect(set.skylightM).toBeUndefined();
  });
  it("drops the citation of a number that was edited", () => {
    const edited = rulesOf(doc({ ...presetRules("scdf", {}), edgeM: 0.2, source: "catatan sendiri" }));
    expect(sourceOf(edited, "edgeM")).toBe("catatan sendiri");
    expect(sourceOf(edited, "pathM")).toContain("10.2.1");
    expect(sourceOf(rulesOf(doc({ ...presetRules("scdf", {}), edgeM: 0.2 })), "edgeM")).toBeNull();
    const both = rulesOf(doc({ ...presetRules("scdf", {}), ...presetRules("zag-italia", rulesOf(doc(presetRules("scdf", {})))) }));
    expect([sourceOf(both, "edgeM"), sourceOf(both, "skylightM")]).toEqual([expect.stringContaining("10.2.1"), expect.stringContaining("ZAG")]);
  });
  it("never calls an incomplete rule checked", () => {
    expect(ruleGaps(doc({ edgeM: 1, maxArrayM: 40 })).join(" ")).toContain("isi lebar jalur");
    expect(ruleGaps(doc({ edgeM: 1, maxArrayM: 40, pathM: 1.2 }))).toEqual([]);
  });
  it("keeps an edge an edge where a small annex touches only part of it", () => {
    const annex = { ...seg, id: "b", polygon: [{ x: 49000, y: -2000 }, { x: 51000, y: -2000 }, { x: 51000, y: 0 }, { x: 49000, y: 0 }] };
    const two = { ...doc({}), segments: [seg, annex] };
    const top = roofEdges(two).filter((e) => e.seg.id === "a" && e.a.y === 0 && e.b.y === 0).map((e) => [Math.round(e.a.x / 100), Math.round(e.b.x / 100)]);
    expect(top).toEqual([[0, 490], [510, 1000]]);
  });
});
