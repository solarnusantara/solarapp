import { describe, expect, it } from "vitest";
import { findings, rulesOf } from "./rules";

const poly = [{ x: 0, y: 0 }, { x: 20000, y: 0 }, { x: 20000, y: 10000 }, { x: 0, y: 10000 }];
const grid = (cols: number, rows: number, x0 = 500, y0 = 500, step = 1020) => Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: x0 + (i % cols) * step, y: y0 + Math.floor(i / cols) * step, w: 1000, h: 1000 }));
const lay = (rules: object, over: any = {}): any => ({ segments: [{ id: "a", polygon: poly, panels: grid(10, 3) }], walkways: [], settings: { rules }, ...over });
const codes = (l: any, bases?: any) => findings(l, bases).map((f) => f.code);

describe("pathway and edge checks", () => {
  it("says nothing without entered values", () => {
    expect(findings(lay({}))).toEqual([]);
    expect(findings(null)).toEqual([]);
    expect(rulesOf({ settings: { rules: { edgeM: "1.2" } } } as any)).toEqual({});
  });
  it("warns when the array is 0.5 m from an edge and 1.2 m is asked", () => {
    const [f] = findings(lay({ edgeM: 1.2 }));
    expect(f.code).toBe("edge");
    expect(f.boxes.length).toBeGreaterThan(0);
    expect(codes(lay({ edgeM: 0.5 }))).toEqual([]);
  });
  it("does not call a join between two segments an edge", () => {
    const two = lay({ edgeM: 0.6 }, { segments: [{ id: "a", polygon: poly, panels: grid(2, 1, 8000, 9000) }, { id: "b", polygon: poly.map((p) => ({ x: p.x, y: p.y + 10000 })), panels: [] }] });
    expect(codes(two)).toEqual([]);
  });
  it("finds a block too long for the entered size, also on a turned roof", () => {
    expect(codes(lay({ maxArrayM: 8, pathM: 1 }))).toEqual(["array"]);
    expect(codes(lay({ maxArrayM: 12, pathM: 1 }))).toEqual([]);
    const turned = grid(10, 3).map((p) => ({ ...p, x: -(p.y + 500) - 500, y: p.x, rot: 90 }));
    expect(codes(lay({ maxArrayM: 8, pathM: 1 }, { segments: [{ id: "a", polygon: poly.map((p) => ({ x: -p.y, y: p.x })), panels: turned }] }))).toEqual(["array"]);
  });
  it("checks walkway width and fall protection by lifeline or parapet", () => {
    const walk = { id: "w", x: 1000, y: 200, w: 8000, h: 600 };
    const l = lay({ pathM: 0.9, fallM: 1, parapetSafeMm: 900 }, { walkways: [walk] });
    expect(codes(l)).toEqual(["path", "fall"]);
    expect(codes({ ...l, roofLines: { s: { kind: "safety", points: [{ x: 0, y: 700 }, { x: 20000, y: 700 }] } } })).toEqual(["path"]);
    expect(codes({ ...l, segments: [{ ...l.segments[0], parapets: [1000, null, null, null] }] })).toEqual(["path"]);
  });
  it("warns about a base too close to the edge", () => expect(codes(lay({ padEdgeM: 0.5 }), [{ x: 200, y: 5000 }, { x: 3000, y: 5000 }])).toEqual(["drain"]));
  it("stays quick with a few thousand modules", () => {
    const l = lay({ edgeM: 1, maxArrayM: 40, pathM: 1 }, { segments: [{ id: "a", polygon: poly.map((p) => ({ x: p.x * 4, y: p.y * 6 })), panels: grid(75, 55) }] });
    const t0 = performance.now();
    findings(l);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
