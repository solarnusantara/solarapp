import { describe, expect, it } from "vitest";
import { DEFAULT_MOUNTING, railRuns, takeoff, velocityPressure, type Box } from "./mounting";

const grid = (cols: number, rows: number, x0 = 0, y0 = 0, w = 1134, h = 2382, gap = 20): Box[] =>
  Array.from({ length: cols * rows }, (_, i) => ({ x: x0 + (i % cols) * (w + gap), y: y0 + Math.floor(i / cols) * (h + gap), w, h }));

describe("mounting take-off", () => {
  it("matches the hand count for 60 rows of 20 modules", () => {
    const t = takeoff(railRuns(grid(20, 60)), DEFAULT_MOUNTING);
    expect(t).toMatchObject({ modules: 1200, runs: 60, rails: 120, bars: 692, splices: 600, midClamps: 2280, endClamps: 240, supports: null });
    expect(t.railM).toBeCloseTo(2767.2, 1);
  });
  it("gives the same count when the array is turned a quarter", () => {
    const turned = grid(20, 3).map((p) => ({ x: p.y, y: p.x, w: p.h, h: p.w }));
    expect(takeoff(railRuns(turned), DEFAULT_MOUNTING)).toEqual(takeoff(railRuns(grid(20, 3)), DEFAULT_MOUNTING));
  });
  it("starts a new rail after a walkway, in any module order", () => {
    const row = [...grid(3, 1), ...grid(2, 1, 5000)].reverse();
    expect(takeoff(railRuns(row), DEFAULT_MOUNTING)).toMatchObject({ runs: 2, rails: 4, midClamps: 6, endClamps: 8 });
  });
  it("counts bars and supports without an extra one at exact lengths", () => {
    const runs = railRuns([{ x: 0, y: 0, w: 2000, h: 3000 }, { x: 2000, y: 0, w: 2200, h: 3000 }]);
    expect(takeoff(runs, { ...DEFAULT_MOUNTING, wastePct: 0, supportSpacingM: 1.4 })).toMatchObject({ splices: 0, bars: 2, supports: 8 });
  });
  it("needs all three wind inputs", () => {
    expect(velocityPressure({ ...DEFAULT_MOUNTING, windMs: 40, heightM: 10 })).toBeNull();
    // Kz at 10 m in exposure C is 1.00 in the code's table.
    expect(velocityPressure({ ...DEFAULT_MOUNTING, windMs: 40, heightM: 10, exposure: "C" })!.kz).toBeCloseTo(1, 2);
    expect(velocityPressure({ ...DEFAULT_MOUNTING, windMs: 40, heightM: 10, exposure: "C" })!.q).toBeCloseTo(0.836, 2);
  });
});
