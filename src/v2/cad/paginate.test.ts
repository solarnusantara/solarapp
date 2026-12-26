import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";
import { Pen } from "./pen";

const PAGE = { x0: 0, y0: 0, x1: 200, y1: 100 };
const words = (p: Pen) => p.ents.flatMap((e) => (e.k === "text" ? [e.t] : []));
const lines = (p: Pen) => p.ents.filter((e) => e.k === "line").length;

describe("cutting a sheet for a smaller room", () => {
  it("moves a legend sample together with its words", () => {
    const pen = new Pen();
    pen.text(10, 10, "Denah");
    pen.line("TEKS", [188, 20], [198, 20]);
    pen.text(203, 21, "Modul surya");
    const pages = paginate(pen, PAGE);
    expect(pages).toHaveLength(2);
    expect(lines(pages[0])).toBe(0);
    expect(words(pages[1])).toContain("Modul surya");
    expect(lines(pages[1])).toBe(1);
  });

  it("leaves no heading behind when its notes go to the next page", () => {
    const pen = new Pen();
    pen.text(10, 10, "Denah");
    pen.text(10, 90, "CATATAN", { b: true });
    for (let i = 0; i < 6; i++) pen.text(10, 95 + i * 4, `Catatan ${i + 1}`);
    const pages = paginate(pen, PAGE);
    expect(words(pages[0])).toEqual(["Denah"]);
    expect(words(pages[1])).toContain("CATATAN");
    expect(words(pages[1])).toContain("Catatan 6");
  });

  it("takes every stroke of a sample and the heading above it along", () => {
    const pen = new Pen();
    pen.text(10, 10, "Denah");
    pen.text(188, 14, "SIMBOL", { b: true });
    pen.line("TEKS", [188, 20], [198, 20]);
    pen.line("TEKS", [190, 17], [192, 18]);
    pen.text(203, 21, "Sekring");
    const pages = paginate(pen, PAGE);
    expect(words(pages[0])).toEqual(["Denah"]);
    expect(lines(pages[0])).toBe(0);
    expect(lines(pages[1])).toBe(2);
  });
});
