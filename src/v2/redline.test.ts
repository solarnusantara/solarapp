import { describe, expect, it } from "vitest";
import { areaOf, cloudPath, numbered, redlinesOf, sketchOf } from "./redline";

const paper = { w: 420, h: 297 }, r = { sheet: "sld", area: [10, 20], text: "Ganti MCCB", by: "Ani", at: "2026-12-26T01:00:00Z" };
describe("komentar pada gambar", () => {
  it("membedakan klik dari tarikan dan tetap di dalam kertas", () => {
    expect(areaOf([50, 50], [52, 51], paper)).toEqual([50, 50]);
    expect(areaOf([80, 90], [20, 30], paper)).toEqual([20, 30, 80, 90]);
    expect(areaOf([-5, 400], [500, 100], paper)).toEqual([0, 100, 420, 297]);
  });
  it("menutup awannya", () => { const d = cloudPath([0, 0, 60, 30]); expect(d.startsWith("M0 0")).toBe(true); expect(d.endsWith("0 0Z")).toBe(true); expect(d).not.toContain("NaN"); });
  it("membuang isian rusak dan hasil yang tidak dikenal", () => {
    expect(redlinesOf([r])).toEqual({}); expect(redlinesOf(null)).toEqual({});
    expect(Object.keys(redlinesOf({ a: r, b: { ...r, area: [1] }, c: { ...r, text: "" }, d: { ...r, area: [1, NaN] }, e: null }))).toEqual(["a"]);
    expect(redlinesOf({ a: { ...r, outcome: "apa", answer: "x" } }).a).toEqual(r);
  });
  it("menomori menurut waktu", () => expect(numbered(redlinesOf({ z: r, a: { ...r, at: "2026-12-26T02:00:00Z" } })).map((x) => [x.id, x.n])).toEqual([["z", 1], ["a", 2]]));
});

describe("coretan bebas dan foto", () => {
  const paper = { w: 420, h: 297 };
  it("menyimpan kotak di depan dan menipiskan titik", () => {
    const s = sketchOf([[10, 10], [10.2, 10.1], [20, 15], [30, 40], [500, 40]], paper)!;
    expect(s.slice(0, 4)).toEqual([10, 10, 420, 40]);
    expect(s).toHaveLength(4 + 8);
    expect(sketchOf([[1, 1], [1.1, 1]], paper)).toBeNull();
  });
  it("membaca kembali coretan dan foto, membuang yang rusak", () => {
    const r = redlinesOf({ a: { sheet: "s", area: [1, 1, 9, 9], text: "t", ink: [1, 1, 9, 9], photos: ["abc-1", 5, "x y/.."] } });
    expect(r.a.ink).toEqual([1, 1, 9, 9]);
    expect(r.a.photos).toEqual(["abc-1"]);
  });
});
