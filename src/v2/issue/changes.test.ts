import { describe, expect, it } from "vitest";
import { changesOf, type Frozen } from "../asBuilt";
import type { Ent } from "../cad/pen";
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
