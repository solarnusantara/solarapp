import { describe, expect, it } from "vitest";
import { generatePanelsForSegment as gen, type FieldSegment } from "../PVLayout";
import { corners, spin } from "../pv/turned";
import { bestRows, rowsAlong } from "./bestRows";
import { rectOf, type Pt } from "./draft";

const seg = (polygon: Pt[], x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "s", name: "A", color: "#fff", polygon, orientation: "landscape", tilt: 0, azimuth: 180, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, panels: [], visible: true, ...x });
const best = (s: FieldSegment, north = 0) => bestRows(s, north, (x) => gen(x));
const turned = (p: Pt[], deg: number) => p.map((q) => { const r = spin(q, deg); return { x: Math.round(r.x), y: Math.round(r.y) }; });
const box = rectOf({ x: 0, y: 0 }, { x: 60_000, y: 40_000 });

describe("rows along the edge that holds most", () => {
  it("a roof drawn slightly askew holds as many modules as the same roof drawn straight", () => {
    const flat = gen(seg(box)).length;
    for (const deg of [0.3, 1.2, -4, 20, -38]) {
      const roof = seg(turned(box, deg)), r = best(roof);
      expect(r.segment.panels.length, `${deg}`).toBe(flat);
      expect(r.before, `${deg}`).toBeLessThan(flat);
      expect(r.segment.rotation).toBeCloseTo(deg, 1);
    }
  });
  it("follows the long sides of a roof traced on a satellite picture, not a short edge that holds a few more", () => {
    // The white factory roof of the drone pictures: 80 x 107 m, its long sides at about -12 degrees.
    const r = best(seg([[88_910, 73_600], [167_600, 59_380], [190_000, 166_500], [108_000, 177_500]].map(([x, y]) => ({ x, y })), { setback: 300, tilt: 10, azimuth: 0, slopeNorth: 0 }));
    expect(r.segment.rotation!).toBeLessThan(-10.5);
    expect(r.segment.rotation!).toBeGreaterThan(-13);
    expect(r.segment.panels.length).toBeGreaterThan(r.before * 0.98);
  });
  it("never holds clearly fewer than before, and leaves a straight roof as it was", () => {
    const r = best(seg(box));
    expect(r.segment.rotation).toBeUndefined();
    expect(r.segment.azimuth).toBe(180);
    expect(r.segment.panels.length).toBe(r.before);
    // An uneven roof traced from a drone picture of a factory.
    for (const p of [[[390, 22], [1750, 14], [1733, 340], [388, 334]], [[387, 348], [1411, 352], [1402, 1122], [383, 1088]], [[1418, 352], [1735, 353], [1722, 819], [1408, 808]]]) {
      const x = best(seg(p.map(([a, b]) => ({ x: Math.round(a * 58.46), y: Math.round(b * 58.46) }))));
      expect(x.segment.panels.length).toBeGreaterThan(x.before);
    }
  });
  it("does not turn the rows to another side of the roof, even when more would fit", () => {
    // 45 degrees is as far as rows may turn, so the short side of a narrow roof is not taken.
    for (const w of [9_000, 11_500, 14_000]) for (const deg of [0, 3, 30]) {
      const r = best(seg(turned(rectOf({ x: 0, y: 0 }, { x: w, y: 50_000 }), deg)));
      expect(Math.abs(r.segment.azimuth - 180)).toBeLessThanOrEqual(45);
    }
  });
  it("ignores a short cut corner and keeps every module on the roof", () => {
    const r = best(seg([{ x: 0, y: 0 }, { x: 60_000, y: 0 }, { x: 60_000, y: 38_000 }, { x: 58_000, y: 40_000 }, { x: 0, y: 40_000 }]));
    expect(r.segment.rotation).toBeUndefined();
    const roof = turned(box, 7), t = best(seg(roof)).segment;
    for (const c of t.panels.flatMap(corners)) { const q = spin(c, -7); expect(q.x).toBeGreaterThan(490); expect(q.x).toBeLessThan(59_510); expect(q.y).toBeGreaterThan(490); expect(q.y).toBeLessThan(39_510); }
  });
  it("faces across the rows, on the side nearest to the azimuth so far", () => {
    expect(rowsAlong(1, 180, 0)).toEqual({ rotation: 1, azimuth: 181 });
    expect(rowsAlong(1, 0, 0)).toEqual({ rotation: 1, azimuth: 1 });
    expect(rowsAlong(-2, 0, 0).azimuth).toBe(358);
    expect(rowsAlong(30, 10, 10).azimuth).toBe(20);
  });
});
