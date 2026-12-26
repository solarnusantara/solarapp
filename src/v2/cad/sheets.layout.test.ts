// The same two rules on every sheet of every kind of project.
import { readFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { PAPERS } from "./paper";
import { base64 } from "./pdf";
import { drawingSet } from "./set";
import { boxesOf, outside, overlaps, type Measure } from "./sheetCheck";
import { micro, optimiser, ownFrame, rich, standard } from "./layout.fixtures";
import { areaOf } from "./clientKop";
import { kopOf } from "./kop";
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

describe("a client's own frame", () => {
  const long = { name: "Gudang contoh dengan nama proyek yang panjang sekali sampai harus dibungkus", client_name: "Klien Contoh Dengan Nama Badan Usaha Yang Panjang", address: "Jalan Contoh Panjang Nomor 123 Blok C, Kelurahan Contoh, Kecamatan Contoh, Kabupaten Contoh 17530" } as never;
  const set = () => { const layout = ownFrame(); return drawingSet({ design: deriveDesign(layout, long), layout, project: long })!; };
  it("has no overlapping or lost lettering", () => {
    expect(set().sheets.flatMap((s) => [...overlaps(s.ents, measure), ...boxesOf(s.ents, measure).filter((b) => b.x0 < 9.7 || b.y0 < 9.7 || b.x1 > 410.3 || b.y1 > 287.3).map((b) => b.t)].map((x) => `${s.no}: ${x}`))).toEqual([]);
  }, 60000);
  it("lays every sheet out inside the free part of the frame", () => {
    const k = kopOf(ownFrame()).own!, a = areaOf(k);
    // Left of the title strip and above the note band, in millimetres of A3.
    expect(a.x * 420).toBeGreaterThan(9); expect((a.x + a.w) * 420).toBeLessThan(321); expect((a.y + a.h) * 297).toBeLessThan(266); expect(a.w * 420).toBeGreaterThan(290);
    const room = { x0: a.x * 420, y0: a.y * 297, x1: (a.x + a.w) * 420, y1: (a.y + a.h) * 297 };
    for (const s of set().sheets) for (const e of s.ents.slice(0, s.body)) {
      const pts = e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : e.k === "text" && e.h ? [e] : [];
      const out = pts.find((p) => p.x < room.x0 - 0.5 || p.x > room.x1 + 0.5 || p.y < room.y0 - 0.5 || p.y > room.y1 + 0.5);
      expect(out ? `${s.no} ${e.k === "text" ? e.t : e.l} ${out.x.toFixed(0)},${out.y.toFixed(0)}` : "").toBe("");
    }
  }, 60000);
  it("states the scale the drawing really has after fitting", () => {
    const plain = drawingSet({ design: deriveDesign(rich(), long), layout: rich(), project: long })!.sheets.find((s) => s.no === "PV-001")!;
    const fitted = set().sheets.find((s) => s.no === "PV-001")!;
    expect(fitted.scale!).toBeGreaterThan(plain.scale! * 1.1);
    expect(fitted.view.scale).toBeCloseTo(plain.view.scale * (fitted.scale! / plain.scale!), 3);
    expect(fitted.ents.some((e) => e.k === "text" && e.t === `1:${Math.round(fitted.scale!)}`)).toBe(true);
  }, 60000);
  it("wraps a long address inside its cell", () => {
    const address = set().sheets[0].ents.flatMap((e) => (e.k === "text" && /Jalan Contoh|Kabupaten|Kecamatan/.test(e.t) && e.x > 320 ? [e] : []));
    expect(address.length).toBeGreaterThan(1);
    for (const e of address) { expect(e.x + measure(e.t, e.h)).toBeLessThan(410); expect(e.h).toBeGreaterThanOrEqual(1.4); }
  }, 60000);
});

describe("written scales", () => {
  const sheets = (paper: string) => { const layout = { ...rich(), paper }; return drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets; };
  const stated = (s: ReturnType<typeof sheets>[number]) => s.ents.flatMap((e) => (e.k === "text" ? [...e.t.matchAll(/skala (?:kira-kira )?1:([\d.]*\d(?:,\d+)?)/gi)].map((m) => Number(m[1].replace(/\./g, "").replace(",", "."))) : []));
  const listed = (list: ReturnType<typeof sheets>) => { const i = list[0].ents.flatMap((e) => (e.k === "text" && /^1:\d/.test(e.t) ? [e.t] : [])); return i; };
  it("change with an enlarged sheet, and the list of other sheets' scales does not", () => {
    const a3 = sheets("A3"), a1 = sheets("A1"), ballast = (l: typeof a3) => stated(l.find((s) => s.no === "PV-008")!);
    expect(ballast(a1)[0]).toBeLessThan(ballast(a3)[0] * 0.6);
    for (const t of listed(a1)) expect(a1.some((s) => s.scale && `1:${Math.round(s.scale).toLocaleString("id-ID")}` === t)).toBe(true);
  }, 60000);
  it("change with a sheet reduced to A4", () => {
    const a3 = sheets("A3"), a4 = sheets("A4"), of = (l: typeof a3) => l.find((s) => s.no === "PV-001")!;
    expect(stated(of(a4))[0]).toBeCloseTo(stated(of(a3))[0] * (420 / 297), 0);
  }, 60000);
});

describe("labels with no proposed wording", () => {
  const sg = (signs: Record<string, string>) => { const base = optimiser(), layout = { ...base, settings: { ...base.settings, signs } }; return drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets.find((s) => s.no === "SG-001")!; };
  const said = (s: ReturnType<typeof sg>) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join("\n"), gaps = (s: ReturnType<typeof sg>) => s.missing.map((m) => m.text).join("\n");
  it("lists the optimiser and rapid shutdown labels as not written", () => {
    const s = sg({});
    expect(said(s)).toContain("Belum diisi"); expect(said(s)).toContain("di tiap inverter");
    expect(gaps(s)).toContain("label optimiser");
    expect(gaps(s)).toContain("label rapid shutdown");
  }, 60000);
  it("prints what was typed, and drops a function the system does not have", () => {
    const s = sg({ optimiser: "Tulisan dari manual", rsd: "Tidak ada" });
    expect(said(s)).toContain("Tulisan dari manual"); expect(said(s)).not.toContain("Belum diisi"); expect(said(s)).not.toContain("Rapid shutdown");
    expect(gaps(s)).not.toMatch(/label optimiser|rapid shutdown/);
  }, 60000);
});
