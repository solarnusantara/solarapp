import { describe, expect, it } from "vitest";
import { areaOf, cloudPath, numbered, redlinesOf } from "./redline";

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
