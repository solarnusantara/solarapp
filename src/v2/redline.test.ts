import { describe, expect, it } from "vitest";
import { PAPER_VIEW } from "./cad/pen";
import { withComments } from "./issue/sheets";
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

describe("teks, penunjuk, ukuran dan cap pada komentar", () => {
  const base = { sheet: "s", area: [10, 10], text: "Geser inverter", by: "Ani", at: "2026-12-26T01:00:00Z" };
  it("disimpan utuh, yang rusak dibuang bentuknya saja", () => {
    const shape = { k: "arrow", pts: [50, 50, 10, 10] };
    expect(redlinesOf({ a: { ...base, shape } }).a.shape).toEqual(shape);
    for (const bad of [{ k: "dim", pts: [1, 1, 2, 2] }, { k: "kotak", pts: [1, 1] }, { k: "text", pts: [1, "a"] }]) expect(redlinesOf({ a: { ...base, shape: bad } }).a.shape).toBeUndefined();
  });
  it("tercetak bersama nomornya, ikut ukuran kertas", () => {
    const list = numbered(redlinesOf({ a: { ...base, shape: { k: "dim", pts: [10, 40, 60, 40, 10, 30] } }, b: { ...base, shape: { k: "stamp", pts: [100, 100], stamp: "REVISI" } } }));
    const out = withComments([{ id: "s", no: "PV-001", title: "T", paper: "A1", ents: [], view: PAPER_VIEW, body: 0 }], list)[0].ents;
    const words = out.flatMap((e) => (e.k === "text" ? [e.t] : []));
    expect(words).toEqual(expect.arrayContaining(["Geser inverter", "REVISI", "1", "2"]));
    const k = 841 / 420;
    expect(out.some((e) => e.k === "line" && e.pts.length === 2 && Math.abs(e.pts[0].y - 30 * k) < 0.01 && Math.abs(e.pts[1].x - 60 * k) < 0.01)).toBe(true);
  });
});
