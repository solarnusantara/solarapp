import { describe, expect, it } from "vitest";
import { layoutDxf } from "../drawings";
import { parseDxf } from "../dxf";
import { applyChanges, compare, say, type Parts } from "./dxfBack";

const design = (): Parts => ({
  obstacles: [
    { id: 1, label: "Skylight", x: 2000, y: 3000, w: 1200, h: 800 },
    { id: 2, label: "Exhaust", x: 8000, y: 3000, w: 1000, h: 1000, shape: "circle", clearMm: 300 },
  ],
  walkways: [{ id: "w1", label: "Jalur", x: 0, y: 9000, w: 20000, h: 600 }],
  segments: [{ id: "a", name: "Segmen A", polygon: [{ x: 0, y: 0 }, { x: 20000, y: 0 }, { x: 20000, y: 10000 }, { x: 0, y: 10000 }], panels: [{ x: 500, y: 500, w: 1100, h: 2300 }] }],
});
const exported = (p: Parts) => parseDxf(layoutDxf({
  modules: p.segments.flatMap((s) => s.panels) as never, areas: p.segments.map((s) => ({ name: s.name, pts: s.polygon, modules: s.panels.length })),
  site: null, obstacles: p.obstacles as never, walkways: p.walkways as never,
}));

describe("edited DXF", () => {
  it("finds nothing in an untouched export", () => {
    const got = compare(exported(design()), design());
    expect(got.changes).toEqual([]);
    expect(got.same).toBe(4);
    expect(got.notes).toEqual([]);
  });

  it("lists a moved obstacle, a new one, a removed walkway, and applies them", () => {
    const theirs = design();
    theirs.obstacles[0].x += 1500;
    theirs.obstacles.push({ id: 3, x: 4000, y: 6000, w: 500, h: 500 });
    theirs.walkways = [];
    const got = compare(exported(theirs), design());
    expect(got.changes.map((c) => `${c.kind} ${c.how}`)).toEqual(["obstacle moved", "obstacle added", "walkway removed"]);
    expect(say(got.changes[0])).toBe("Dipindah 1,5 m ke kanan");
    const next = applyChanges(design(), got.changes, 100);
    expect(next.obstacles.map((o) => [o.id, o.x, o.y, o.w])).toEqual([[1, 3500, 3000, 1200], [2, 8000, 3000, 1000], [101, 4000, 6000, 500]]);
    expect(next.walkways).toEqual([]);
    expect(compare(exported(theirs), next).changes).toEqual([]);
  });

  it("follows a reshaped area and a moved circle, keeping the circle a circle", () => {
    const theirs = design();
    theirs.segments[0].polygon = [{ x: 0, y: 0 }, { x: 24000, y: 0 }, { x: 24000, y: 10000 }, { x: 0, y: 10000 }];
    theirs.obstacles[1].y += 2000;
    const got = compare(exported(theirs), design());
    expect(got.changes.map((c) => `${c.kind} ${c.how}`)).toEqual(["obstacle moved", "area reshaped"]);
    const next = applyChanges(design(), got.changes);
    expect(next.obstacles[1]).toMatchObject({ shape: "circle", x: 8000, y: 5000, clearMm: 300 });
    expect(next.segments[0].polygon[1]).toEqual({ x: 24000, y: 0 });
  });

  it("refuses a drawing that is not an export of a layout", () => {
    expect(() => compare({ paths: [{ layer: "DINDING", pts: [[0, 0], [1, 1]] }], texts: [], absent: [], mmPerUnit: 1, box: { x: 0, y: 0, w: 1, h: 1 }, skipped: {} }, design())).toThrow(/bukan ekspor/);
  });
});
