// The same two rules on every sheet of every kind of project.
import { readFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { PAPERS } from "./paper";
import { base64 } from "./pdf";
import { drawingSet } from "./set";
import { outside, overlaps, type Measure } from "./sheetCheck";
import { micro, optimiser, rich, standard } from "./layout.fixtures";
import { plant } from "./plantFixture";

const doc = new jsPDF({ unit: "mm" });
for (const [style, name] of [["normal", "regular"], ["bold", "bold"]] as const) { doc.addFileToVFS(`${name}.ttf`, base64(readFileSync(`src/v2/cad/font/gambar-${name}.ttf`).buffer as ArrayBuffer)); doc.addFont(`${name}.ttf`, "g", style); }
export const measure: Measure = (t, h, bold) => { doc.setFont("g", bold ? "bold" : "normal"); doc.setFontSize((h / 0.7) * (72 / 25.4)); return doc.getTextWidth(t); };

const project = { name: "Gudang contoh dengan nama proyek yang cukup panjang untuk dua baris", client_name: "Klien Contoh" } as never;
export function problems(layout: any): string[] {
  const set = drawingSet({ design: deriveDesign(layout, null), layout, project })!;
  return set.sheets.flatMap((s) => [...overlaps(s.ents, measure), ...outside(s.ents, measure, PAPERS[s.paper ?? "A3"])].map((x) => `${s.no}: ${x}`));
}

describe("every sheet", () => {
  for (const [name, make] of [["standard", standard], ["rich", rich], ["rich on A1", () => ({ ...rich(), paper: "A1" })], ["large", () => plant(2)], ["microinverter", micro], ["optimiser", optimiser]] as const)
    it(`has no overlapping or lost lettering: ${name}`, () => expect(problems(make())).toEqual([]), 60000);
});

describe("ballast plan", () => {
  it("dimensions the roof, not whatever stands beside it", () => {
    const layout = rich(), set = drawingSet({ design: deriveDesign(layout, null), layout, project })!;
    const overall = set.sheets.find((s) => s.no === "PV-008")!.ents.flatMap((e) => (e.k === "text" && /^\d{5}$/.test(e.t) ? [Number(e.t)] : []));
    // Two 60 m blocks, from y 600 to 30800.
    expect(overall.sort((a, b) => a - b)).toEqual([30200, 60000]);
  }, 60000);
});

describe("building views", () => {
  const sheets = () => { const layout = rich(); return drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets; };
  const words = (s: { ents: Array<{ k: string }> }) => s.ents.map((e) => (e as { t?: string }).t ?? "").join(" | ");
  it("cuts every roof area, and names the ones that share a cut", () => {
    const cuts = sheets().filter((s) => s.no.startsWith("PV-006"));
    expect(cuts.map(words).join()).toMatch(/BLOK A/);
    expect(cuts.map(words).join()).toMatch(/BLOK B|BLOK A, B/);
  }, 60000);
  it("draws the sloped roof with its ridge and modules, to the height the slope gives", () => {
    const view = sheets().find((s) => s.no === "PV-011")!;
    expect(words(view)).toMatch(/puncak 1\d{4}/);
    expect(view.ents.filter((e) => e.k === "line" && e.l === "PV_MODUL").length).toBeGreaterThan(10);
  }, 60000);
});

describe("setting out", () => {
  it("prints the support pattern of every rail", () => {
    for (const make of [rich, standard, () => plant(2)]) {
      const layout = make(), sheets = drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets;
      const all = sheets.filter((s) => s.id.startsWith("setout-")), texts = (list: typeof all) => list.flatMap((s) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])));
      // Named in a rail list, and printed as a row with its spacings.
      for (const block of all.filter((s) => /^PV-003-\w+$/.test(s.no))) {
        const own = all.filter((s) => s.no === block.no || s.no.startsWith(`${block.no}-`)), used = new Set(texts(own.slice(1)).filter((t) => /^P\d+$/.test(t)));
        const printed = own.filter((s) => s.id === block.id || s.id.includes("-pola-")).flatMap((s) => texts([s]).filter((t) => /^P\d+$/.test(t)));
        expect([...used].filter((t) => !printed.includes(t))).toEqual([]);
        expect(used.size).toBeGreaterThan(0);
      }
      expect(texts(all).join()).not.toContain("tidak muat di tabel");
    }
  }, 60000);
});
