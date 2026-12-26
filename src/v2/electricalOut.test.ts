import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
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
    const { lines } = of(layout(200, { lvmdpM: 40, traySpanM: 1.5, trayLenM: 3, trayRunM: 20 }));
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
