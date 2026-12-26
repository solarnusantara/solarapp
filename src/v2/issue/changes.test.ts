import { describe, expect, it } from "vitest";
import { changesOf, reasonFor, reasonsFrom, type Frozen } from "../asBuilt";
import { table } from "../cad/frame";
import { PAPER_VIEW, Pen, type Ent } from "../cad/pen";
import { overlay } from "./sheets";
import type { DrawingSet } from "../cad/set";
import { blockersOf, studyOf } from "./gate";
import { neededFor } from "./MissingList";
import { diffTables } from "./tableDiff";
import { changedBoxes } from "./marks";

const roof = (n: number, x = 0) => ({ name: "Segmen A", tilt: 10, azimuth: 0, outline: [x, 0, x + 20000, 0, x + 20000, 10000, x, 10000], modules: Array.from({ length: n }, (_, i) => [x + i * 1200, 500, 1134, 2278, 0]).flat() });
const frozen = (id: string, r: ReturnType<typeof roof>, walk: string): Frozen => ({ module: "m", inverter: "i", stringCable: "", acCable: "", roofs: { [id]: r }, keepouts: { [walk]: { label: "Jalur jalan 1", box: [0, 0, 100, 100] } }, strings: {}, equipment: {} });

describe("revisi sesudah ganti varian", () => {
  it("membandingkan yang berubah, bukan atap dihapus dan atap baru", () => {
    expect(changesOf(frozen("s1", roof(10), "w-1"), frozen("s2", roof(10), "w-2"))).toEqual([]);
    const [c, ...rest] = changesOf(frozen("s1", roof(10), "w-1"), frozen("s2", roof(8), "w-2"));
    expect(rest).toEqual([]);
    expect(c.detail).toBe("2 modul dihapus; total 10 menjadi 8");
  });
  it("atap di tempat lain tetap dua hal", () => {
    expect(changesOf(frozen("s1", roof(3), "w"), frozen("s2", roof(3, 50000), "w")).map((c) => c.detail.split(",")[0])).toEqual(["atap baru", "atap dihapus"]);
  });
});

describe("awan revisi", () => {
  const line = (x0: number, y0: number, x1: number, y1: number): Ent => ({ k: "line", l: "SEGMEN", pts: [{ x: x0, y: y0 }, { x: x1, y: y1 }] });
  it("tidak mengelilingi seluruh denah bila yang berubah hanya sekelilingnya", () => {
    const boxes = changedBoxes([line(20, 20, 260, 20), line(260, 20, 260, 180), line(260, 180, 20, 180), line(20, 180, 20, 20)]);
    const middle = boxes.some(([x0, y0, x1, y1]) => x0 < 140 && x1 > 140 && y0 < 100 && y1 > 100);
    expect(middle).toBe(false);
    expect(boxes.length).toBeGreaterThan(1);
  });
});

describe("banding lembar tabel", () => {
  const sheet = (rows: string[][]) => { const p = new Pen(); table(p, 24, 14, 200, { title: "Daftar material", widths: [0.1, 0.6, 0.3], head: ["No", "Uraian", "Jumlah"], rows }); return p.ents; };
  const was = sheet([["1", "Modul", "578"], ["2", "Rel", "90"]]), now = sheet([["1", "Modul", "564"], ["2", "Klem", "12"], ["3", "Rel", "90"]]);
  it("menyebut baris yang berubah, nomor urut yang bergeser tidak dihitung", () => {
    const d = diffTables(was, now)!;
    expect(d.rows).toEqual([{ table: "DAFTAR MATERIAL", was: "1 | Modul | 578", now: "1 | Modul | 564" }, { table: "DAFTAR MATERIAL", now: "2 | Klem | 12" }]);
    expect(d.added.filter((e) => e.k === "line")).toHaveLength(2);
    expect(d.same.some((e) => e.k === "text" && e.t === "Rel")).toBe(true);
    expect(overlay({ ...shown, ents: was, body: was.length }, { ...shown, ents: now, body: now.length }).removed).toEqual([]);
  });
  it("lembar yang gambarnya berubah tetap ditumpuk", () => {
    expect(diffTables(was, [...now, { k: "line", l: "SEGMEN", pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }])).toBeNull();
  });
});
const shown = { id: "bq", no: "BQ-001", title: "BOQ", view: PAPER_VIEW };

describe("syarat terbit", () => {
  const set = { sheets: [{ id: "sld", no: "EL-001", missing: [{ text: "Data LVMDP" }] }, { id: "basis", no: "GN-002", missing: [{ text: "Dampak harmonisa" }, { text: "Data LVMDP" }] }], blocked: [] } as unknown as DrawingSet;
  it("kajian PLN tidak menahan konstruksi kecuali proyek bilang termasuk lingkup", () => {
    const b = blockersOf(set, [], []);
    expect(b.gaps.map((g) => g.text)).toEqual(["Data LVMDP"]);
    expect(b.later.map((g) => g.text)).toEqual(["Dampak harmonisa"]);
    expect(neededFor(b.gaps[0])).toBe("lembar EL-001 dan permohonan ke PLN");
    expect(blockersOf(set, [], [], true).gaps).toHaveLength(2);
    expect(studyOf({ settings: { studyInScope: true } })).toBe(true);
    expect(studyOf({})).toBe(false);
  });
});

describe("catatan lapangan sebagai alasan", () => {
  it("menjadi alasan tiap perubahan yang dipilih dan menyebut catatannya", () => {
    const changes = [{ key: "atap:s1", subject: "Segmen A", detail: "2 modul dihapus" }], r = reasonsFrom(changes, "Ada pipa", { by: "Ani", at: "2026-12-26T01:00:00Z" }, "c-1");
    expect(reasonFor(changes[0], r)).toMatchObject({ text: "Ada pipa", note: "c-1" });
  });
});
