import { describe, expect, it } from "vitest";
import { computeInsetPolygon, generatePanelsForSegment } from "../PVLayout";

const box = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

describe("jarak tepi", () => {
  it("memajukan setiap sisi, juga saat digambar berlawanan arah", () => {
    const want = [{ x: 500, y: 500 }, { x: 9500, y: 500 }, { x: 9500, y: 4500 }, { x: 500, y: 4500 }];
    expect(computeInsetPolygon(box(10000, 5000), 500)).toEqual(want);
    expect(new Set(computeInsetPolygon(box(10000, 5000).reverse(), 500).map((p) => `${p.x},${p.y}`))).toEqual(new Set(want.map((p) => `${p.x},${p.y}`)));
  });
  it("tidak menyisakan area kalau lebih besar dari atapnya", () => {
    for (const setback of [2501, 6000, 50000]) expect(computeInsetPolygon(box(10000, 5000), setback)).toEqual([]);
    const seg = { id: "a", name: "A", polygon: box(63300, 29370), setback: 50000, gap: 20, orientation: "portrait", moduleWidth: 1134, moduleHeight: 2382, tilt: 10, azimuth: 0, panels: [] } as any;
    expect(generatePanelsForSegment(seg)).toEqual([]);
    expect(generatePanelsForSegment({ ...seg, setback: 500 }).length).toBeGreaterThan(500);
  });
  it("membuang sisi pendek yang habis, bukan membaliknya", () => {
    // Persegi 10 × 10 m dengan sudut terpotong 0,2 m: pada 2 m potongan itu sudah tidak ada.
    const cut = [{ x: 200, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 10000 }, { x: 0, y: 10000 }, { x: 0, y: 200 }];
    expect(new Set(computeInsetPolygon(cut, 2000).map((p) => `${p.x},${p.y}`))).toEqual(new Set(["2000,2000", "8000,2000", "8000,8000", "2000,8000"]));
  });
});
