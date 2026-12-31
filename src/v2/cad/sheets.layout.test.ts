// The same two rules on every sheet of every kind of project.
import { SCALES } from "../drawings";
import { readFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { PAPERS } from "./paper";
import { base64 } from "./pdf";
import { drawingSet } from "./set";
import { boxesOf, collisions, crossed, outside, overlaps, textBox, tooSmall, type Measure } from "./sheetCheck";
import { partName } from "../roof/sheets";
import { Pen } from "./pen";
import { MIN_TEXT } from "./pen";
import { paperScale, usePaper } from "./frame";
import { Detail } from "./detailKit";
import { clientFrame, micro, optimiser, ownFrame, rich, standard } from "./layout.fixtures";
import { areaOf } from "./clientKop";
import { kopOf } from "./kop";
import { plant } from "./plantFixture";

const doc = new jsPDF({ unit: "mm" });
for (const [style, name] of [["normal", "regular"], ["bold", "bold"]] as const) { doc.addFileToVFS(`${name}.ttf`, base64(readFileSync(`src/v2/cad/font/gambar-${name}.ttf`).buffer as ArrayBuffer)); doc.addFont(`${name}.ttf`, "g", style); }
export const measure: Measure = (t, h, bold) => { doc.setFont("g", bold ? "bold" : "normal"); doc.setFontSize((h / 0.7) * (72 / 25.4)); return doc.getTextWidth(t); };

const project = { name: "Gudang contoh dengan nama proyek yang cukup panjang untuk dua baris", client_name: "Klien Contoh" } as never;
type Sheets = NonNullable<ReturnType<typeof drawingSet>>["sheets"];
const words = (ents: Sheets[number]["ents"]) => ents.flatMap((e) => (e.k === "text" && e.h ? [e] : []));
/** The list of drawings and each title block say the same scale, and a numbered one is what the drawing says or is drawn at. */
function scales(sheets: Sheets): string[] {
  // Each page of the list is read by itself: rows of two pages share their height.
  const pages = sheets.filter((s) => s.no.startsWith("GN-001")).map((s) => words(s.ents));
  return sheets.flatMap((s) => {
    const covers = pages.find((list) => list.some((e) => e.t === s.no && list.some((o) => o !== e && Math.abs(o.y - e.y) < 0.01 && o.x > e.x))) ?? [];
    const row = covers.find((e) => e.t === s.no && covers.some((o) => o !== e && Math.abs(o.y - e.y) < 0.01 && o.x > e.x));
    const listed = row && covers.filter((o) => Math.abs(o.y - row.y) < 0.01 && o.x > row.x && o.x < row.x + 140 * paperScale(s.paper ?? "A3")).sort((a, b) => a.x - b.x)[1]?.t;
    const block = words(s.ents.slice(s.body)), at = block.findIndex((e) => e.t === "Skala"), title = at >= 0 ? block[at + 1]?.t : undefined;
    const out: string[] = [];
    if (listed === undefined) out.push("not in the list");
    else if (title !== undefined && (title === "Tanpa" ? "-" : title) !== listed) out.push(`list says ${listed}, title block ${title}`);
    const said = words(s.ents.slice(0, s.body)).flatMap((e) => [...e.t.matchAll(/skala (?:kira-kira )?(1:[\d.]*\d(?:,\d+)?)/gi)].map((m) => m[1]));
    if (listed?.startsWith("1:") && said.length && !said.includes(listed)) out.push(`listed ${listed}, drawing says ${[...new Set(said)].join(" ")}`);
    return out.map((x) => `${s.no}: ${x}`);
  });
}
/** Everything that must hold on every sheet. */
function faults(sheets: Sheets, client = false): string[] {
  // A client's frame has its own border, closer to the edge than ours on the left.
  const off = (s: Sheets[number]) => (client ? boxesOf(s.ents, measure).filter((b) => b.x0 < 9.7 || b.y0 < 9.7 || b.x1 > 410.3 || b.y1 > 287.3).map((b) => `"${b.t}" off the frame`) : outside(s.ents, measure, PAPERS[s.paper ?? "A3"]));
  return [...scales(sheets), ...sheets.flatMap((s) => [
    ...overlaps(s.ents, measure), ...off(s), ...crossed(s.ents, measure), ...(s.view.scale > 1 ? collisions(s.ents, measure) : []), ...tooSmall(s.ents, MIN_TEXT * Math.max(1, paperScale(s.paper ?? "A3"))),
    ...words(s.ents).filter((e) => /\b(\S+) sampai \1(?!\S)/.test(e.t) || /\.\.$/.test(e.t)).map((e) => `reads "${e.t}"`),
  ].map((x) => `${s.no}: ${x}`))];
}
export function problems(layout: any): string[] {
  return faults(drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets, !!layout.kop?.own);
}

describe("every sheet", () => {
  for (const [name, make] of [["standard", standard], ["rich", rich], ["rich on A1", () => ({ ...rich(), paper: "A1" })], ["standard on A2", () => ({ ...standard(), paper: "A2" })], ["large", () => plant(2)], ["microinverter", micro], ["optimiser", optimiser]] as const)
    it(`has no overlapping or lost lettering: ${name}`, () => expect(problems(make())).toEqual([]), 60000);
});

describe("plan sheets", () => {
  const busy = () => { const l = rich(); return { ...l, settings: { ...l.settings, ladders: [{ x: 3000, y: 1200 }, { x: 3200, y: 1200 }] } }; };
  for (const paper of ["A1", "A3"]) for (const client of [false, true])
    it(`keep texts, tags and arrows apart on ${paper}, ${client ? "client" : "own"} frame`, () => {
      const l = { ...busy(), paper, ...(client && { kop: { own: clientFrame() } }) };
      const set = drawingSet({ design: deriveDesign(l as never, project), layout: l as never, project })!;
      expect(set.sheets.filter((s) => s.view.scale > 1).flatMap((s) => collisions(s.ents, measure).map((x) => `${s.no}: ${x}`))).toEqual([]);
    }, 60000);
});

describe("written scales", () => {
  const written = (sheets: Sheets) => sheets.flatMap((s) => words(s.ents).flatMap((e) => [...e.t.matchAll(/(?:skala (?:kira-kira )?|^)1:([\d.]+(?:,\d+)?)(?![\d])/gi)].map((m) => ({ no: s.no, scale: Number(m[1].replace(/\./g, "").replace(",", ".")) }))));
  for (const [name, make] of [["standard", standard], ["large", () => plant(2)], ["microinverter", micro], ["a client frame", () => ({ ...rich(), kop: { own: clientFrame() } })]] as const)
    for (const paper of ["A4", "A3", "A2", "A1"])
      it(`are standard ones: ${name} on ${paper}`, () => {
        const l = { ...make(), paper }, set = drawingSet({ design: deriveDesign(l as never, project), layout: l as never, project })!;
        expect(written(set.sheets).filter((w) => !SCALES.includes(w.scale))).toEqual([]);
      }, 60000);
});

describe("our title block", () => {
  it("holds a long project name and a long address inside their cell", () => {
    const address = "Jalan Kawasan Industri Contoh Raya Blok AA Nomor 12 sampai 14, Kelurahan Contoh Sekali, Kecamatan Contoh Selatan, Kabupaten Contoh, Provinsi Contoh 17530, Indonesia";
    const long = { ...(project as object), name: "Pembangkit surya atap gudang dan kantor cabang utama tahap kedua", address } as typeof project, l = standard();
    const set = drawingSet({ design: deriveDesign(l, long), layout: l, project: long })!;
    for (const s of set.sheets) {
      expect([...overlaps(s.ents, measure), ...crossed(s.ents, measure)].map((x) => `${s.no}: ${x}`)).toEqual([]);
      const cell = words(s.ents).filter((e) => e.x > 200 && /Jalan Kawasan|Kelurahan|Kecamatan|Kabupaten|Indonesia/.test(e.t) && e.y > 200);
      expect(cell.length).toBeLessThanOrEqual(2);
    }
    expect(words(set.sheets[0].ents).map((e) => e.t).join(" ")).toContain("Provinsi Contoh 17530, Indonesia");
  }, 60000);
});

describe("verdicts", () => {
  it("prints what was never computed as not computed, not as failed", () => {
    // Zones filled in, the server never asked.
    const base = optimiser(), layout = { ...base, settings: { ...base.settings, roofZones: { ballastKg: 20 } } }, set = drawingSet({ design: deriveDesign(layout, null), layout, project })!;
    const cover = words(set.sheets[0].ents), row = cover.find((e) => e.t.startsWith("Cek angin"))!;
    expect(cover.filter((e) => Math.abs(e.y - row.y) < 0.01).map((e) => e.t)).toContain("Belum dihitung");
  }, 60000);
});

describe("part names of an enlarged plan", () => {
  it("stay inside their part, or go outside the plan with a leader", () => {
    const plan = { x: 30, y: 30, w: 200, h: 100 };
    for (const part of [{ x: 30, y: 30, w: 60, h: 40 }, { x: 228, y: 30, w: 2, h: 40 }, { x: 100, y: 128, w: 60, h: 2 }, { x: 227, y: 30, w: 3, h: 40 }]) {
      const p = new Pen(); partName(p, "PV-008-4", part, plan);
      const [name] = words(p.ents), box = textBox(name, measure), inside = box.x0 >= part.x && box.x1 <= part.x + part.w && box.y0 >= part.y && box.y1 <= part.y + part.h;
      expect(box.x1).toBeLessThanOrEqual(plan.x + plan.w);
      const apart = box.x1 <= part.x || box.x0 >= part.x + part.w || box.y1 <= part.y || box.y0 >= part.y + part.h;
      if (!inside) { expect(apart).toBe(true); expect(box.y0).toBeGreaterThan(10); expect(p.ents.some((e) => e.k === "line")).toBe(true); }
    }
  });
});

describe("rail names", () => {
  it("stand clear of the rails and their supports", () => {
    const layout = rich(), sheets = drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets.filter((s) => /^PV-003-\w+$/.test(s.no));
    for (const s of sheets) {
      const names = words(s.ents).filter((e) => /^R\d+$/.test(e.t) && e.clear).map((e) => textBox(e, measure));
      expect(names.length).toBeGreaterThan(5);
      const on = s.ents.flatMap((e) => (e.k === "circle" && e.l === "DUDUKAN" ? [e] : [])).filter((c) => names.some((b) => c.x + c.r > b.x0 && c.x - c.r < b.x1 && c.y + c.r > b.y0 && c.y - c.r < b.y1));
      expect(on.length).toBe(0);
    }
  }, 60000);
});

describe("detail scales", () => {
  it("are the largest standard one that fits, on the paper they are printed on", () => {
    // 16,2 m across 243 mm of an A3 box: 1:75 on A3; the same box printed twice as large takes 1:40.
    for (const [paper, standard] of [["A3", 75], ["A1", 40]] as const) {
      usePaper(paper);
      try { expect(new Detail(new Pen(), { x: 21, y: 11, w: 279, h: 229 }, "Uji", { x: 0, y: 0, w: 16200, h: 6000 }, []).scale / paperScale(paper)).toBeCloseTo(standard, 0); }
      finally { usePaper("A3"); }
    }
  });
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
  const sheets = () => { const layout = rich(); const set = drawingSet({ design: deriveDesign(layout, null), layout, project })!; return [...set.sheets, ...set.off]; };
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
    expect(faults(set().sheets, true)).toEqual([]);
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
  it("states the scale of the plan laid out for its room", () => {
    const plain = drawingSet({ design: deriveDesign(rich(), long), layout: rich(), project: long })!.sheets.find((s) => s.no === "PV-001")!;
    const fitted = set().sheets.find((s) => s.no === "PV-001")!;
    // A wide plan takes the whole width of the room, so it gives up at most what the room itself is smaller by.
    expect(fitted.scale!).toBeGreaterThanOrEqual(plain.scale!);
    expect(fitted.view.scale).toBe(fitted.scale);
    expect(fitted.ents.some((e) => e.k === "text" && e.t === `1:${fitted.scale!.toLocaleString("id-ID")}`)).toBe(true);
  }, 60000);
  it("wraps a long address inside its cell", () => {
    const address = set().sheets[0].ents.flatMap((e) => (e.k === "text" && /Jalan Contoh|Kabupaten|Kecamatan/.test(e.t) && e.x > 320 ? [e] : []));
    expect(address.length).toBeGreaterThan(1);
    for (const e of address) { expect(e.x + measure(e.t, e.h)).toBeLessThan(410); expect(e.h).toBeGreaterThanOrEqual(MIN_TEXT); }
  }, 60000);
});

describe("written scales", () => {
  const sheets = (paper: string) => { const layout = { ...rich(), paper }; return drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets; };
  const stated = (s: ReturnType<typeof sheets>[number]) => s.ents.flatMap((e) => (e.k === "text" ? [...e.t.matchAll(/skala (?:kira-kira )?1:([\d.]*\d(?:,\d+)?)/gi)].map((m) => Number(m[1].replace(/\./g, "").replace(",", "."))) : []));
  const listed = (list: ReturnType<typeof sheets>) => { const i = list[0].ents.flatMap((e) => (e.k === "text" && /^1:\d/.test(e.t) ? [e.t] : [])); return i; };
  it("change with an enlarged sheet, in the drawing and in the list alike", () => {
    const a3 = sheets("A3"), a1 = sheets("A1"), ballast = (l: typeof a3) => stated(l.find((s) => s.no === "PV-008")!);
    expect(ballast(a1)[0]).toBeLessThan(ballast(a3)[0] * 0.6);
    for (const t of listed(a1).slice(0, -1)) expect(a1.some((s) => s.scale && `1:${Math.round(s.scale).toLocaleString("id-ID")}` === t) || a1.some((s) => stated(s).map((v) => `1:${v.toLocaleString("id-ID")}`).includes(t))).toBe(true);
  }, 60000);
  it("change with a sheet reduced to A4", () => {
    const a3 = sheets("A3"), a4 = sheets("A4"), of = (l: typeof a3) => l.find((s) => s.no === "PV-001")!;
    expect(stated(of(a4))[0]).toBeGreaterThan(stated(of(a3))[0]);
    expect(SCALES).toContain(stated(of(a4))[0]);
  }, 60000);
});

describe("optimiser and rapid shutdown labels", () => {
  const sg = (signs: Record<string, string>) => { const base = optimiser(), layout = { ...base, settings: { ...base.settings, signs } }; return drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets.find((s) => s.no === "SG-001")!; };
  const said = (s: ReturnType<typeof sg>) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join("\n"), gaps = (s: ReturnType<typeof sg>) => s.missing.map((m) => m.text).join("\n");
  it("proposes both, and names the source of the one taken from a standard", () => {
    const s = sg({}), words = said(s).replace(/\n/g, " ");
    expect(words).not.toContain("Belum diisi"); expect(words).toContain("di tiap inverter");
    expect(words).toContain("OPTIMISER DI BAWAH MODUL");
    expect(words).toContain("RAPID SHUTDOWN SWITCH");
    expect(words).toContain("690.56(C)");
    expect(gaps(s)).not.toMatch(/label optimiser|rapid shutdown/);
  }, 60000);
  it("prints what was typed, and drops a function the system does not have", () => {
    const s = sg({ optimiser: "Tulisan dari manual", rsd: "Tidak ada" });
    expect(said(s)).toContain("Tulisan dari manual"); expect(said(s)).not.toContain("Belum diisi"); expect(said(s)).not.toMatch(/rapid shutdown/i);
    expect(gaps(s)).not.toMatch(/label optimiser|rapid shutdown/);
  }, 60000);
});
