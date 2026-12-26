import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { drawingSet } from "./set";
import { FRAME, TITLE } from "./frame";
import { PAPERS, type PaperName } from "./paper";
import { textW, type Ent } from "./pen";
import { sheetsPdf } from "./pdf";
import { toDxf } from "./dxfOut";

let id = 0;
const layout = (paper?: string): any => ({ paper, settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000 }, segments: [{ id: "s0", name: "Atap", tilt: 10, azimuth: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, polygon: [{ x: 0, y: 0 }, { x: 60000, y: 0 }, { x: 60000, y: 30000 }, { x: 0, y: 30000 }], panels: Array.from({ length: 300 }, (_, i) => ({ id: ++id, x: 1000 + (i % 50) * 1154, y: 1000 + Math.floor(i / 50) * 2402, w: 1134, h: 2382 })) }] });
const build = (paper?: string) => drawingSet({ design: deriveDesign(layout(paper), null), layout: layout(paper), project: null })!;
const reach = (ents: Ent[]) => ents.flatMap((e) => (e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : e.k === "circle" ? [e] : e.k === "image" ? [e, { x: e.x + e.w, y: e.y + e.h }] : [{ x: e.x, y: e.y }]));

describe("ukuran kertas", () => {
  const a3 = build();
  it("A3 tetap sama persis, dan sesudah ukuran lain dipakai pun tetap", () => {
    build("A1");
    expect([FRAME.x1, FRAME.y1, TITLE.x, TITLE.y]).toEqual([410, 287, 230, 241]);
    expect(build("A3").sheets).toEqual(a3.sheets);
  });
  it.each(["A4", "A2", "A1"] as PaperName[])("%s: lembar yang sama, semua di dalam kertas, mengisi lebarnya", (paper) => {
    const set = build(paper), { w, h } = PAPERS[paper];
    expect(set.sheets.map((s) => s.id)).toEqual(expect.arrayContaining(["cover", "layout", "mounting"]));
    for (const s of set.sheets) {
      expect(s.paper).toBe(paper);
      const pts = reach(s.ents);
      expect(Math.max(...pts.map((p) => p.x)), s.no).toBeLessThanOrEqual(w + 0.5);
      expect(Math.max(...pts.map((p) => p.y)), s.no).toBeLessThanOrEqual(h + 0.5);
      expect(Math.max(...pts.map((p) => p.x)), s.no).toBeGreaterThan(w * 0.9);
    }
  });
  it("di A1 seluruh lembar diperbesar dua kali: skala standar lebih besar dan tulisan tetap terbaca bila dicetak di A3", () => {
    const set = build("A1"), at = (s: typeof a3, i: string) => s.sheets.find((x) => x.id === i)!;
    expect(at(set, "layout").scale!).toBeLessThan(at(a3, "layout").scale!);
    expect(at(set, "layout").ents.filter((e) => e.k === "text").some((e) => e.k === "text" && Math.abs(e.h - 3.6) < 0.02)).toBe(true);
    // The title block names the paper it is printed on.
    expect(at(set, "layout").ents.some((e) => e.k === "text" && e.t === "A1" && e.x < 841)).toBe(true);
  });
  it("tulisan tidak menabrak kop", () => {
    for (const paper of ["A2", "A1"] as PaperName[]) {
      const { w, h } = PAPERS[paper], x0 = w - 190, y0 = h - 56;
      for (const s of build(paper).sheets) for (const e of s.ents.slice(0, s.body)) if (e.k === "text" && !e.rot && e.h) {
        const left = e.x - (e.a === "m" ? textW(e.t, e.h) / 2 : e.a === "e" ? textW(e.t, e.h) : 0);
        expect(e.y - e.h > y0 && left + textW(e.t, e.h) * 0.6 > x0 && e.y < y0 + 46, `${paper} ${s.no} ${e.t}`).toBe(false);
      }
    }
  });
  it("PDF memakai ukuran halamannya, DXF tetap terbaca", async () => {
    const { readFileSync, writeFileSync } = await import("node:fs");
    const font = (f: string) => readFileSync(new URL(`./font/${f}`, import.meta.url)).toString("base64"), fonts = { regular: font("gambar-regular.ttf"), bold: font("gambar-bold.ttf") };
    const set = build("A1"), pdf = await sheetsPdf(set.sheets, "uji", { fonts }), text = Buffer.from(await pdf.arrayBuffer()).toString("latin1");
    // 841 × 594 mm in points.
    expect(text).toMatch(/MediaBox \[0 0 2383\.9\d* 1683\.7\d*\]/);
    const plan = set.sheets.find((s) => s.id === "layout")!, dxf = toDxf(plan.ents, plan.view, undefined, "A1");
    expect(dxf).toContain("ISO_full_bleed_A1_(841.00_x_594.00_MM)");
    if (process.env.LB_OUT) {
      writeFileSync(`${process.env.LB_OUT}/lb-a1.pdf`, Buffer.from(await pdf.arrayBuffer()));
      writeFileSync(`${process.env.LB_OUT}/lb-a1.dxf`, dxf);
      for (const p of ["A4", "A2"]) writeFileSync(`${process.env.LB_OUT}/lb-${p}.pdf`, Buffer.from(await (await sheetsPdf(build(p).sheets, p, { fonts })).arrayBuffer()));
    }
  }, 60000);
});
