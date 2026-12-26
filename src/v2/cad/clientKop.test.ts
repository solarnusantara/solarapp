import { describe, expect, it } from "vitest";
import { clientFromDxf, clientKopOf } from "./clientKop";
import { toDxf } from "./dxfOut";
import { usePaper, frame, type TitleData } from "./frame";
import { NO_KOP } from "./kop";
import { PAPER_VIEW, Pen, type Ent } from "./pen";

/** A title block of 180 x 40 mm, as another program might write it. */
const file = () => {
  const p = new Pen();
  p.box("KOP", 0, 0, 180, 40);
  p.line("KOP", [0, 20], [180, 20]);
  p.text(2, 6, "PT KLIEN CONTOH", { h: 3 });
  return toDxf(p.ents, PAPER_VIEW);
};
const data = (own: ReturnType<typeof clientFromDxf>): TitleData => ({ project: "Atap Gudang", address: "", client: "Klien", title: "Tata letak modul", type: "Gambar", no: "PV-001", sheet: 2, sheets: 9, scale: "1:150", capacity: "", meta: { rev: "B", status: "Draf", prepared: "Ani", checked: "", approved: "", date: "" } as any, date: "26/12/2026", kop: { ...NO_KOP, own } });
const texts = (ents: Ent[]) => ents.flatMap((e) => (e.k === "text" ? [e.t] : []));

describe("kop milik klien", () => {
  const own = { ...clientFromDxf(file(), "kop.dxf"), marks: { no: { x: 0.6, y: 0.8, h: 3 }, sheet: { x: 0.8, y: 0.8, h: 2 }, title: { x: 0.02, y: 0.8, h: 3 } } };
  it("dikenali sebagai kotak judul dan tersimpan utuh", () => {
    expect(own.mode).toBe("box");
    expect(own.aspect).toBeCloseTo(4.5, 1);
    expect(clientKopOf(JSON.parse(JSON.stringify(own)))).toEqual(own);
    expect(clientKopOf({ lines: 3 })).toBeNull();
  });
  it("menggantikan kotak judul, diisi nilai lembar, di sudut kanan bawah tiap ukuran", () => {
    for (const paper of ["A3", "A1"] as const) {
      // Composed at A3 whatever the paper; the finished sheet is what gets enlarged.
      usePaper(paper);
      const p = new Pen();
      frame(p, data(own));
      usePaper("A3");
      expect(texts(p.ents)).toEqual(expect.arrayContaining(["PT KLIEN CONTOH", "PV-001", "2 / 9", "Tata letak modul"]));
      expect(texts(p.ents)).not.toContain("Pemilik dokumen");
      const at = p.ents.find((e) => e.k === "text" && e.t === "PV-001")!, edge = [410, 287];
      expect(at.k === "text" && at.x < edge[0] && at.x > edge[0] - 180 && at.y < edge[1] && at.y > edge[1] - 46).toBe(true);
      expect(toDxf(p.ents, PAPER_VIEW, 1, paper)).toContain("PT KLIEN CONTOH");
    }
  });
  it("bingkai penuh menggantikan bingkai studio", () => {
    const p = new Pen();
    p.box("KOP", 0, 0, 420, 297); p.box("KOP", 300, 250, 110, 40);
    const whole = clientFromDxf(toDxf(p.ents, PAPER_VIEW), "a3.dxf");
    expect(whole.mode).toBe("sheet");
    const q = new Pen();
    frame(q, data({ ...whole, marks: { no: { x: 0.8, y: 0.95, h: 3 } } }));
    expect(texts(q.ents)).toEqual(["PV-001"]);
    expect(q.ents.some((e) => e.l === "BINGKAI")).toBe(false);
  });
});
