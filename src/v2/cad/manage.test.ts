import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { reword, numbersFor, validNo } from "./manage";
import { clip, ownNo } from "./own";
import { kopOf, traceOutlines } from "./kop";
import { drawingSet } from "./set";
import { toDxf } from "./dxfOut";
import { sheetsPdf } from "./pdf";
import { decode, encode, planIssue, sheetSig } from "../issue/store";
import type { Ent } from "./pen";

const roof = (more: object = {}): any => {
  let id = 0;
  return { settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000 }, segments: [{ id: "s0", name: "Atap", tilt: 10, azimuth: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, polygon: [{ x: 0, y: 0 }, { x: 30000, y: 0 }, { x: 30000, y: 20000 }, { x: 0, y: 20000 }], panels: Array.from({ length: 80 }, (_, i) => ({ id: ++id, x: 1000 + (i % 20) * 1154, y: 1000 + Math.floor(i / 20) * 2402, w: 1134, h: 2382 })) }], ...more };
};
const build = (layout: any) => drawingSet({ design: deriveDesign(layout, null), layout, project: null })!;
const texts = (ents: Ent[]) => ents.flatMap((e) => (e.k === "text" ? [e.t] : []));
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("susunan set gambar", () => {
  const base = build(roof());
  it("proyek tanpa pengaturan baru mendapat lembar yang persis sama", () => {
    const empty = build(roof({ sheetSet: {}, sheetOrder: [], ownSheets: {}, ownItems: {}, kop: {} }));
    expect(empty.sheets).toEqual(base.sheets);
    expect(empty.off.map((s) => s.id)).toEqual(base.off.map((s) => s.id));
    expect(empty.off.map((s) => s.id)).toEqual(expect.arrayContaining(["detail-attach", "roof-section", "detail-inverter", "load"]));
  });
  it("lembar bawaan yang disembunyikan bisa ditampilkan lagi dengan off: false", () => {
    const shown = build(roof({ sheetSet: { "detail-attach": { off: false } } }));
    expect(shown.sheets.some((s) => s.id === "detail-attach")).toBe(true);
    expect(shown.off.some((s) => s.id === "detail-attach")).toBe(false);
  });
  it("lembar yang disembunyikan keluar dari set, daftar, dan jumlah lembar, dan bisa kembali", () => {
    const set = build(roof({ sheetSet: { layout: { off: true } } }));
    expect(set.sheets.map((s) => s.id)).toEqual(base.sheets.map((s) => s.id).filter((i) => i !== "layout"));
    expect(set.off.map((s) => s.id)).toEqual(expect.arrayContaining(["layout", ...base.off.map((s) => s.id)]));
    expect(texts(set.sheets[0].ents)).not.toContain("PV-001");
    expect(texts(set.sheets[0].ents)).toContain(`1 / ${base.sheets.length - 1}`);
  });
  it("nomor dan judul baru ikut ke daftar gambar, rujukan antar lembar, dan diterbitkan lagi", () => {
    const set = build(roof({ sheetSet: { basis: { no: "X-9" }, layout: { title: "Denah atap" } } }));
    expect(texts(set.sheets[0].ents)).toEqual(expect.arrayContaining(["X-9", "Denah atap", "Standar acuan dan dasar desain ada di X-9."]));
    expect(sheetSig(set.sheets.find((s) => s.id === "layout")!)).not.toBe(sheetSig(base.sheets.find((s) => s.id === "layout")!));
  });
  it("urutan berubah di dalam kelompoknya", () => {
    const ids = base.index.slice(1).map((r) => r.id), at = ids.indexOf("mounting");
    [ids[at - 1], ids[at]] = [ids[at], ids[at - 1]];
    const set = build(roof({ sheetOrder: ids }));
    expect(set.sheets.map((s) => s.id).indexOf("mounting")).toBe(base.sheets.findIndex((s) => s.id === "mounting") - 1);
  });
  it("tidak pernah dua nomor sama", () => {
    const set = build(roof({ sheetSet: { mounting: { no: "PV-001" }, load: { no: "PV-001" } } }));
    const nos = set.index.map((r) => r.no);
    expect(new Set(nos).size).toBe(nos.length);
    expect(set.index.find((r) => r.id === "mounting")!.no).toBe("PV-001");
    expect([...numbersFor([{ id: "a", no: "1" }, { id: "b", no: "1" }], {}).values()]).toEqual(["1", "1-A"]);
    expect([validNo("AR-01/A"), validNo("AB-001"), validNo("")]).toEqual([true, false, false]);
  });
  it("menulis ulang rujukan, termasuk yang lembarnya tidak disertakan", () => {
    const say = reword(new Map([["EL-001", null], ["EL-003", "E-3"]]));
    expect(say("EL-001, EL-003. Sistem TN-S")).toBe("E-3. Sistem TN-S");
    expect(say("Lihat EL-001")).toBe("Lihat lembar yang tidak disertakan");
  });
});

describe("lembar sendiri", () => {
  const view = (id: string, x: number, show: string, scale: number) => ({ id, sheet: "own-1", z: 1, t: "view", x, y: 20, w: 150, h: 120, show, scale, cx: 12000, cy: 6000 });
  const layout = roof({
    ownSheets: { "own-1": { id: "own-1", seq: 1, title: "Detail atap", group: "LT" } },
    ownItems: {
      v1: view("v1", 25, "layout", 200), v2: view("v2", 200, "mounting", 100),
      d: { id: "d", sheet: "own-1", z: 2, t: "dim", mode: "aligned", a: { x: 40, y: 80 }, b: { x: 90, y: 80 }, at: { x: 65, y: 72 } },
      t: { id: "t", sheet: "own-1", z: 3, t: "table", x: 30, y: 180, w: 100, title: "Daftar", rows: [["A", "B"], ["1", "2"]] },
      n: { id: "n", sheet: "own-1", z: 4, t: "note", x: 150, y: 180, w: 80, title: "Catatan", text: "Cek di lapangan" },
      i: { id: "i", sheet: "own-1", z: 5, t: "image", x: 250, y: 180, w: 20, h: 20, data: PNG, name: "foto.png" },
      bad: { id: "bad", sheet: "own-1", z: 6, t: "image", x: 0, y: 0, w: 1, h: 1, data: "data:image/svg+xml;base64,AAAA", name: "x" },
    },
  });
  const sheet = build(layout).sheets.find((s) => s.id === "own-1")!;
  it("punya jendela yang terpotong rapi, ukuran sebenarnya, dan tanpa berkas yang tidak sah", () => {
    expect(sheet.no).toBe(ownNo({ seq: 1 }));
    expect(sheet.view.panes).toHaveLength(2);
    for (const e of sheet.ents) if (e.v !== undefined && e.k === "line") { const p = sheet.view.panes![e.v]; for (const q of e.pts) { expect(q.x).toBeGreaterThanOrEqual(p.x0 - 1e-3); expect(q.x).toBeLessThanOrEqual(p.x1 + 1e-3); expect(q.y).toBeLessThanOrEqual(p.y1 + 1e-3); } }
    // 50 mm of paper over a window at 1:200 is 10 m of roof.
    expect(texts(sheet.ents)).toContain("10000");
    expect(sheet.ents.filter((e) => e.k === "image")).toHaveLength(1);
  });
  it("tetap sama setelah dibekukan, dan masuk rencana terbit", () => {
    const back = decode(JSON.parse(JSON.stringify(encode(sheet.ents))));
    expect(back.map((e) => [e.k, e.v])).toEqual(sheet.ents.map((e) => [e.k, e.v]));
    expect(planIssue([sheet], [], "review").changed).toHaveLength(1);
  });
  it("menjadi dua viewport di DXF dan bisa dibuat PDF", async () => {
    const dxf = toDxf(sheet.ents, sheet.view);
    expect(dxf.match(/AcDbViewport\r\n/g)!.length).toBe(3);
    expect(dxf).toContain("Gambar: foto.png");
    const { readFileSync, writeFileSync } = await import("node:fs");
    const font = (f: string) => readFileSync(new URL(`./font/${f}`, import.meta.url)).toString("base64");
    const pdf = await sheetsPdf([sheet], "uji", { fonts: { regular: font("gambar-regular.ttf"), bold: font("gambar-bold.ttf") } });
    expect(pdf.size).toBeGreaterThan(5000);
    if (process.env.LB_OUT) writeFileSync(`${process.env.LB_OUT}/lb-own.dxf`, dxf);
  });
  it("memotong garis di tepi jendela", () => {
    const out = clip([{ k: "line", l: "KOP", pts: [{ x: -5, y: 5 }, { x: 15, y: 5 }] }, { k: "circle", l: "KOP", x: 50, y: 50, r: 1 }], { x0: 0, y0: 0, x1: 10, y1: 10 });
    expect(out).toEqual([{ k: "line", l: "KOP", close: false, pts: [{ x: 0, y: 5 }, { x: 10, y: 5 }] }]);
  });
});

describe("kop gambar", () => {
  const kop = { company: "PT Contoh Energi", address: "Jl. Contoh 1, Bandung", logo: { data: PNG, w: 100, h: 40, rings: [[0, 0, 1, 0, 1, 1]] }, fields: [{ label: "SIUJK", value: "123" }, { label: "Konsultan", value: "PT Uji" }, { label: "Nomor kontrak", value: "7/SPK" }], checked: { name: "Budi", date: "2026-12-01" }, approved: { name: "Sari", date: "" } };
  const set = build(roof({ kop }));
  it("tercetak di semua lembar tanpa dianggap perubahan gambar", () => {
    for (const s of set.sheets) expect(texts(s.ents)).toEqual(expect.arrayContaining(["PT Contoh Energi", "SIUJK: 123", "Budi", "01/12/2026", "Sari"]));
    expect(set.sheets.every((s) => s.ents.some((e) => e.k === "image"))).toBe(true);
    const base = build(roof());
    expect(sheetSig(set.sheets[2])).toBe(sheetSig(base.sheets[2]));
  });
  it("menolak isi yang bukan gambar raster", () => {
    expect(kopOf({ kop: { logo: { data: "data:image/svg+xml;base64,AAAA", w: 1, h: 1 } } } as any).logo).toBeNull();
    expect(kopOf({ kop: { logo: { data: 'x" onload="y', w: 1, h: 1 } } } as any).logo).toBeNull();
  });
  it("menelusuri garis tepi logo", () => {
    const ink = new Uint8Array(100);
    for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) ink[y * 10 + x] = 1;
    const [ring] = traceOutlines(ink, 10, 10);
    expect(ring).toHaveLength(8);
    expect([Math.min(...ring), Math.max(...ring)]).toEqual([0.2, 0.8]);
  });
});

describe("tulisan di lembar buatan program", () => {
  const item = (id: string, sheet: string, more: object) => ({ id, sheet, z: 1, ...more });
  const plain = build(roof()), at = (set: typeof plain, i: string) => set.sheets.find((s) => s.id === i)!;
  const pane = at(plain, "layout").view.pane!, x = pane.x0 + 30, y = pane.y0 + 30;
  const items = {
    a: item("a", "layout", { t: "arrow", a: { x, y }, b: { x: x + 20, y: y + 20 }, text: "Cek talang" }),
    s: item("s", "layout", { t: "stamp", x, y: y + 40, text: "UNTUK PERSETUJUAN" }),
    d: item("d", "layout", { t: "dim", mode: "aligned", a: { x, y: y + 60 }, b: { x: x + 50, y: y + 60 }, at: { x: x + 25, y: y + 54 } }),
    c: item("c", "cover", { t: "text", at: { x: 30, y: 250 }, text: "Catatan di sampul", h: 2.5 }),
  };
  const set = build(roof({ ownItems: items }));
  it("tercetak di lembarnya saja, membuatnya terbit ulang, dan ukurannya ukuran atap", () => {
    expect(texts(at(set, "layout").ents)).toEqual(expect.arrayContaining(["Cek talang", "UNTUK PERSETUJUAN", String(50 * at(set, "layout").view.scale)]));
    expect(texts(at(set, "cover").ents)).toContain("Catatan di sampul");
    expect(sheetSig(at(set, "layout"))).not.toBe(sheetSig(at(plain, "layout")));
    expect(sheetSig(at(set, "cover"))).not.toBe(sheetSig(at(plain, "cover")));
    expect(at(set, "mounting").ents).toEqual(at(plain, "mounting").ents);
    expect(toDxf(at(set, "layout").ents, at(set, "layout").view)).toContain("Cek talang");
  });
  it("pindah bersama ukuran kertas", () => {
    const big = build(roof({ ownItems: items, paper: "A1" }));
    const t = at(big, "layout").ents.find((e) => e.k === "text" && e.t === "UNTUK PERSETUJUAN")!;
    expect(t.k === "text" && t.x).toBeGreaterThan(x * 1.9 + 30);
  });
});
