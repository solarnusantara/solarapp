import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
import { drawingSet } from "./cad/set";
import { spacingProblems } from "./cad/spacing";
import { tagLabelsHtml, tagList } from "./cad/tags";
import { deriveDesign } from "./design";
import { inverterRows } from "./electrical";
import { starterLayout } from "./quickStart";

const layout = (kwp: number, site: object = {}) => { const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any; return { ...l, settings: { ...l.settings, siteData: site } }; };
const of = (l: any) => { const d = deriveDesign(l, null), rows = inverterRows(d); return { d, rows, tags: tagList(d, rows, cableList(d, rows)), lines: designLines(d, l) }; };

describe("labels", () => {
  const { tags, d } = of(layout(200));
  it("has a label for every code of the single line diagram and two markers for every cable", () => {
    const names = tags.map((t) => t.tag);
    for (const t of ["PV1", "INV-1", "QD1", "FD1", "QA1", "ACDB", "QA0", "FA1", "WA1", "PE1", "WA0", "G1"]) expect(names).toContain(t);
    expect(tags.filter((t) => t.kind === "cable").every((t) => t.copies === 2)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    expect(tagLabelsHtml(tags, "<x>")).not.toContain("<x>");
    expect(d.solution).not.toBeNull();
  });
});

describe("bill of quantities", () => {
  it("lists every device of the diagram once, with no empty quantity when the site data is there", () => {
    const { lines } = of(layout(200, { lvmdpM: 40, traySpanM: 1.5, trayLenM: 3, trayRunM: 20, earthRods: 1 }));
    expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
    for (const id of ["sync-inv-1", "sync-dc-isolator", "sync-dc-spd", "sync-acdb", "sync-spd-ac", "sync-spd-fuse", "sync-incomer", "sync-main-cable", "sync-earth"]) expect(lines.map((l) => l.id)).toContain(id);
    // The one left over is a mounting count, asked for in Data lapangan.
    expect(lines.filter((l) => l.quantity === null && l.id !== "sync-mp-small")).toEqual([]);
  });
  it("is empty for an empty project", () => expect(of(null).lines).toEqual([]));
  it("says which field a missing quantity waits for", () => {
    const gaps = of(layout(200)).lines.filter((l) => l.quantity === null);
    expect(gaps.every((l) => /^(Isi|Pilih)/.test(l.from))).toBe(true);
  });
});

describe("equipment elevation", () => {
  const sheets = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets;
  const words = (l: any, no: string) => sheets(l).find((s) => s.no === no)?.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join(" ") ?? "";
  it("draws every inverter, four to a sheet, and the panel once its size is known", () => {
    const l = layout(1000, { acdbWmm: 800, acdbHmm: 1200, acdbDmm: 300 }), n = deriveDesign(l, null).solution!.inverterCount;
    expect(n).toBeGreaterThan(4);
    expect(words(l, "CV-001-2")).toContain("INV-5");
    expect(words(l, "CV-003")).toContain("ACDB");
    expect(sheets(layout(200)).some((s) => s.no === "CV-003")).toBe(false);
  });
  it("keeps drawing past 32 inverters", () => {
    const l = { ...layout(1000), electricalConfig: { inverterId: "huawei-sun2000-10ktl-m1", inverterCount: 41 } };
    expect(words(l, "CV-001-11")).toContain("INV-41");
  });
  it("warns when an inverter stands in the free room of another", () => {
    const l = layout(1000, { invSideMm: 3000 }), d = deriveDesign(l, null), pins = d.solution!.inverterPins;
    const close = { ...l, electricalConfig: { inverterId: d.solution!.inverter.id, inverterCount: pins.length, inverterPins: pins.map((p, i) => ({ ...p, x: i * 500, y: 0, userDragged: true })) } };
    expect(spacingProblems(deriveDesign(close, null)).length).toBeGreaterThan(0);
    expect(words(close, "GN-001")).toContain("Ruang bebas inverter");
    expect(spacingProblems(deriveDesign(layout(1000), null))).toEqual([]);
  });
  it("adds supports at tray joints only when the maker says so", () => {
    const tray = { a: { kind: "tray", points: [{ x: 0, y: 0 }, { x: 30000, y: 0 }] } }, q = (more: object) => designLines(deriveDesign({ ...layout(200, { traySpanM: 1.5, trayLenM: 3, ...more }), roofLines: tray }, null), { ...layout(200, { traySpanM: 1.5, trayLenM: 3, ...more }), roofLines: tray }).find((x) => x.id === "sync-mp-tray-support")!.quantity!;
    expect(q({ traySpliceExtra: 1 }) - q({})).toBe(9);
  });
});
