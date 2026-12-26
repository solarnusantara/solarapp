import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";
import { Pen } from "./pen";

const PAGE = { x0: 0, y0: 0, x1: 200, y1: 100 };
const words = (p: Pen) => p.ents.flatMap((e) => (e.k === "text" ? [e.t] : []));
const lines = (p: Pen) => p.ents.filter((e) => e.k === "line").length;
/** A drawing that leaves no room beside it, so what stands outside has to go to another page. */
const full = () => { const pen = new Pen(); pen.box("TEKS", 0, 0, 199, 99); return pen; };

describe("cutting a sheet for a smaller room", () => {
  it("moves a legend sample together with its words", () => {
    const pen = full();
    pen.text(10, 10, "Denah");
    pen.line("TEKS", [188, 20], [198, 20]);
    pen.text(203, 21, "Modul surya");
    const pages = paginate(pen, PAGE);
    expect(pages).toHaveLength(2);
    expect(lines(pages[0])).toBe(1);
    expect(words(pages[1])).toContain("Modul surya");
    expect(lines(pages[1])).toBe(1);
  });

  it("leaves no heading behind when its notes go to the next page", () => {
    const pen = full();
    pen.text(10, 10, "Denah");
    pen.text(10, 108, "CATATAN", { b: true });
    for (let i = 0; i < 6; i++) pen.text(10, 113 + i * 4, `Catatan ${i + 1}`);
    const pages = paginate(pen, PAGE);
    expect(words(pages[0])).toEqual(["Denah"]);
    expect(words(pages[1])).toContain("CATATAN");
    expect(words(pages[1])).toContain("Catatan 6");
  });

  it("takes every stroke of a sample and the heading above it along", () => {
    const pen = full();
    pen.text(10, 10, "Denah");
    pen.text(188, 14, "SIMBOL", { b: true });
    pen.line("TEKS", [188, 20], [198, 20]);
    pen.line("TEKS", [190, 17], [192, 18]);
    pen.text(203, 21, "Sekring");
    const pages = paginate(pen, PAGE);
    expect(words(pages[0])).toEqual(["Denah"]);
    expect(lines(pages[0])).toBe(1);
    expect(lines(pages[1])).toBe(2);
  });

  it("uses free room on the first page before adding one, and loses nothing", () => {
    const pen = new Pen();
    pen.box("TEKS", 0, 0, 100, 40);
    pen.text(210, 10, "CATATAN", { b: true });
    for (let i = 0; i < 4; i++) pen.text(210, 15 + i * 4, `Catatan ${i + 1}`);
    const pages = paginate(pen, PAGE);
    expect(pages).toHaveLength(1);
    expect(words(pages[0])).toEqual(["CATATAN", "Catatan 1", "Catatan 2", "Catatan 3", "Catatan 4"]);
    for (const e of pages[0].ents) if (e.k === "text") expect(e.x).toBeLessThan(200);
  });

  it("does not pull a dimension strip along with the notes beside it", () => {
    const pen = full();
    for (let x = 40; x < 190; x += 7) { pen.line("TEKS", [x, 50], [x + 7, 50]); pen.line("TEKS", [x, 48], [x, 52]); }
    pen.text(204, 51, "1. Ukuran dalam mm");
    const pages = paginate(pen, PAGE);
    expect(words(pages[1])).toContain("1. Ukuran dalam mm");
    expect(lines(pages[1])).toBe(0);
    const xs = pages.flatMap((page) => page.ents.flatMap((e) => (e.k === "line" ? e.pts.map((q) => q.x) : [])));
    expect(Math.max(...xs)).toBeLessThanOrEqual(PAGE.x1);
  });

  it("keeps an indented, two-column symbol list above the table that follows it", () => {
    const pen = full();
    pen.text(210, 10, "SIMBOL", { b: true });
    pen.text(214, 20, "Fuse");
    pen.text(264, 20, "Pembumian");
    pen.text(210, 140, "DATA ARRAY", { b: true });
    const pages = paginate(pen, PAGE);
    const at = pages.slice(1).flatMap((page) => words(page));
    expect(at).toEqual(["SIMBOL", "Fuse", "Pembumian", "DATA ARRAY"]);
    const ys = pages.slice(1).flatMap((page) => page.ents.flatMap((e) => (e.k === "text" ? [e.y] : [])));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });
});
