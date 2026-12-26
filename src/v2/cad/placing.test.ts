import { describe, expect, it } from "vitest";
import { onPaper, validItem, drawOwn, type ArrowItem } from "./own";
import { addPoint, arrowOf, promptOf, tableRows } from "./placing";

describe("menulis di lembar seperti menggambar di atap", () => {
  it("penunjuk diklik dari ujung panah, disimpan seperti dulu", () => {
    expect(arrowOf([{ x: 1, y: 1 }])).toBeNull();
    expect(arrowOf([{ x: 50, y: 60 }, { x: 20, y: 30 }])).toEqual({ a: { x: 20, y: 30 }, b: { x: 50, y: 60 } });
    expect(arrowOf([{ x: 50, y: 60 }, { x: 40, y: 30 }, { x: 20, y: 30 }])).toEqual({ a: { x: 20, y: 30 }, b: { x: 50, y: 60 }, via: [{ x: 40, y: 30 }] });
  });
  it("titik belok ikut digambar, ikut ukuran kertas, dan yang rusak ditolak", () => {
    const item = { id: "i", sheet: "s", z: 1, t: "arrow", text: "Trafo", ...arrowOf([{ x: 50, y: 60 }, { x: 40, y: 30 }, { x: 20, y: 30 }])! } as ArrowItem;
    expect(validItem(item)).toBe(true);
    expect(validItem({ ...item, via: [{ x: "a" }] })).toBe(false);
    expect((onPaper(item, 840) as ArrowItem).via).toEqual([{ x: 80, y: 60 }]);
    const line = drawOwn([item], {} as never).ents[0];
    expect(line.k === "line" && line.pts).toEqual([item.a, item.via![0], item.b]);
  });
  it("kata dan urutannya sama dengan alat atap", () => {
    expect([0, 1, 2].map((n) => promptOf("dim", n))).toEqual(["Titik pertama", "Titik kedua", "Tempat garis ukuran"]);
    expect(promptOf("arrow", 1)).toBe("Titik belok berikutnya, Enter untuk menulis");
    expect(addPoint([{ x: 1, y: 1 }], { x: 1.2, y: 1 })).toHaveLength(1);
  });
  it("tabel diketik kolom x baris", () => {
    expect(tableRows("4x2")).toEqual([["Kolom 1", "Kolom 2", "Kolom 3", "Kolom 4"], ["", "", "", ""]]);
    expect(tableRows("")).toHaveLength(3);
    expect(tableRows("tiga")).toBeNull();
    expect(tableRows("40x2")).toBeNull();
  });
});
