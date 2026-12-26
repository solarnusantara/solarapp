import { describe, expect, it } from "vitest";
import { computeInsetPolygon, generatePanelsForSegment, type FieldSegment, type Obstacle } from "../PVLayout";
import { blocks, gapBetween, outlineOf, setbackOf, shapeFrom, staleEdges } from "./shape";
import { corners, spin } from "./turned";

const box = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
const seg = (more: Partial<FieldSegment> = {}) => ({ id: "s", name: "S", polygon: box(30000, 20000), orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWidth: 1134, moduleHeight: 2278, panels: [], visible: true, ...more }) as unknown as FieldSegment;
const nearest = (panels: Array<{ x: number; y: number; w: number; h: number; rot?: number }>, poly: Array<{ x: number; y: number }>) => Math.min(...panels.map((p) => gapBetween(corners(p), poly)));
const unit = (more: Partial<Obstacle> = {}): Obstacle => ({ id: 1, x: 10000, y: 8000, w: 2000, h: 1500, label: "AC", ...more });

describe("setback per edge", () => {
  it("moves each edge by its own value, also when drawn the other way round", () => {
    expect(computeInsetPolygon(box(10000, 5000), [1000, 300, 300, 300])).toEqual([{ x: 300, y: 1000 }, { x: 9700, y: 1000 }, { x: 9700, y: 4700 }, { x: 300, y: 4700 }]);
  });
  it("keeps modules 1 m from the chosen edge and 0,3 m from the others", () => {
    const s = seg({ edgeSetbacks: [1000, null, null, null] }), panels = generatePanelsForSegment(s);
    expect(Math.min(...panels.map((p) => p.y))).toBe(1000);
    expect(Math.min(...panels.map((p) => p.x))).toBe(300);
  });
  it("holds on a turned roof", () => {
    const turned = seg({ rotation: 30, polygon: box(30000, 20000).map((p) => spin(p, 30)), edgeSetbacks: [2000, null, null, null] });
    const panels = generatePanelsForSegment(turned), [a, b] = turned.polygon;
    expect(panels.length).toBeGreaterThan(50);
    const off = (p: { x: number; y: number }) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
    expect(Math.min(...panels.flatMap((p) => corners(p).map(off)))).toBeGreaterThan(1998);
  });
  it("takes the widest value on every edge once the corners no longer match", () => {
    const s = seg({ edgeSetbacks: [1000, null, null] });
    expect(staleEdges(s)).toBe(true);
    expect(setbackOf(s)).toBe(1000);
    expect(setbackOf(seg())).toBe(300);
  });
});

describe("obstacle shapes and clearance", () => {
  it("keeps 600 mm clear around one unit", () => {
    const o = unit({ clearMm: 600 }), panels = generatePanelsForSegment(seg(), [o]);
    expect(nearest(panels, outlineOf(o))).toBeGreaterThanOrEqual(599);
    expect(panels.length).toBeLessThan(generatePanelsForSegment(seg(), [unit()]).length);
  });
  it("leaves no module on a round vent, and more room than its square would", () => {
    const round = unit({ shape: "circle", w: 6000, h: 6000 }), panels = generatePanelsForSegment(seg(), [round]);
    for (const p of panels) {
      const dx = Math.max(p.x - 13000, 0, 13000 - p.x - p.w), dy = Math.max(p.y - 11000, 0, 11000 - p.y - p.h);
      expect(Math.hypot(dx, dy)).toBeGreaterThan(2999);
    }
    expect(panels.length).toBeGreaterThanOrEqual(generatePanelsForSegment(seg(), [unit({ w: 6000, h: 6000 })]).length);
  });
  it("follows a free shape and lets modules into its notch", () => {
    const ell = { ...unit(), ...shapeFrom([{ x: 8000, y: 4000 }, { x: 20000, y: 4000 }, { x: 20000, y: 8000 }, { x: 12000, y: 8000 }, { x: 12000, y: 16000 }, { x: 8000, y: 16000 }]) };
    expect([ell.x, ell.y, ell.w, ell.h]).toEqual([8000, 4000, 12000, 12000]);
    const panels = generatePanelsForSegment(seg(), [ell]), inNotch = panels.filter((p) => p.x > 12500 && p.y > 8500 && p.x < 18000 && p.y < 13000);
    expect(inNotch.length).toBeGreaterThan(0);
    expect(panels.some((p) => blocks(ell, p))).toBe(false);
    expect(panels.some((p) => p.x < 11000 && p.x + p.w > 9000 && p.y < 15000 && p.y + p.h > 9000)).toBe(false);
  });
  it("moves the shape with its box", () => {
    const tri = { ...unit(), ...shapeFrom([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 0, y: 4000 }]) };
    expect(outlineOf({ ...tri, x: 1000, y: 2000 })).toEqual([{ x: 1000, y: 2000 }, { x: 5000, y: 2000 }, { x: 1000, y: 6000 }]);
  });
  it("places a few thousand modules around shaped obstacles quickly", () => {
    const many = Array.from({ length: 40 }, (_, i) => unit({ id: i, x: 5000 + (i % 8) * 20000, y: 5000 + Math.floor(i / 8) * 18000, shape: i % 2 ? "circle" : undefined, w: 2000, h: 2000, clearMm: 600 }));
    const t = performance.now(), panels = generatePanelsForSegment(seg({ polygon: box(170000, 95000) }), many);
    expect(panels.length).toBeGreaterThan(4000);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});
